import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto"

import {
	BadRequestException,
	HttpException,
	HttpStatus,
	Injectable,
	Logger,
	ServiceUnavailableException,
} from "@nestjs/common"
import { and, count, eq, gt, isNull, lt, max, type SQL, sql, sum } from "drizzle-orm"

import { DatabaseService, type Transaction } from "../database/database.service.js"
import { authChallenges } from "../database/schema.js"
import { requireEnv } from "../env.js"
import { MailService } from "../mail/mail.service.js"

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const CODE_LIFETIME = 10 * MINUTE
const MAX_ATTEMPTS = 5

// Every limit is per network (IP address), so a stranger can't use up a player's allowance.
const RESEND_COOLDOWN = MINUTE
const MAX_CODES_PER_EMAIL_PER_HOUR = 5
const MAX_WRONG_PER_EMAIL_PER_DAY = 20
// High enough for a whole field to sign in on the course's Wi-Fi.
const MAX_CODES_PER_HOUR = 60
const MAX_WRONG_PER_DAY = 100

/** Emailed one-time codes, which prove that someone can read an address. */
@Injectable()
export class CodesService {
	private readonly logger = new Logger(CodesService.name)
	private readonly secret = requireEnv("AUTH_SECRET")

	constructor(
		private readonly database: DatabaseService,
		private readonly mail: MailService,
	) {}

	/**
	 * Emails a code, and returns the ID that is needed to use it. Only whoever asked for the code has
	 * the ID, so nobody else can use up its attempts. Pass userId when that player is changing their
	 * address to this one.
	 */
	async send(email: string, ip: string, userId: string | null = null): Promise<string> {
		const { db } = this.database
		const now = Date.now()
		await db.delete(authChallenges).where(lt(authChallenges.createdAt, new Date(now - DAY)))
		await this.checkLimits(email, ip, now)

		const id = randomUUID()
		const code = randomInt(1_000_000).toString().padStart(6, "0")
		await db.insert(authChallenges).values({
			id,
			email,
			userId,
			codeDigest: this.digest(id, code),
			ip,
			createdAt: new Date(now),
			expiresAt: new Date(now + CODE_LIFETIME),
		})

		const purpose = userId ? "confirm your new email address for" : "sign in to"
		try {
			await this.mail.send({
				to: email,
				// First in the subject, so the code can be read from a notification.
				subject: `${code} is your BHMC Groups code`,
				text: `Enter this code to ${purpose} BHMC Groups:\n\n${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.\n`,
			})
		} catch (error) {
			// Only the error's code, because its message can contain the address.
			this.logger.error(`A code could not be emailed: ${(error as { code?: string }).code}`)
			// Let the player try again without waiting.
			await db.delete(authChallenges).where(eq(authChallenges.id, id))
			throw new ServiceUnavailableException("We couldn't send the email. Try again.")
		}
		return id
	}

	/**
	 * Uses up a code and runs `work` in the same transaction, so a code works once, and is still
	 * good if `work` fails. Throws if the code is wrong, expired, used, or tried too often.
	 */
	async redeem<T>(
		id: string,
		code: string,
		userId: string | null,
		work: (tx: Transaction, email: string) => Promise<T>,
	): Promise<T> {
		const { db } = this.database
		const [challenge] = await db
			.select()
			.from(authChallenges)
			.where(
				and(
					eq(authChallenges.id, id),
					userId ? eq(authChallenges.userId, userId) : isNull(authChallenges.userId),
				),
			)
		if (!challenge || challenge.consumedAt || challenge.expiresAt <= new Date()) {
			throw new BadRequestException("That code has expired. Ask for a new one.")
		}

		// Count the attempt before checking it, so parallel guesses can't get past the limit.
		const [counted] = await db
			.update(authChallenges)
			.set({ attempts: sql`${authChallenges.attempts} + 1` })
			.where(and(eq(authChallenges.id, id), lt(authChallenges.attempts, MAX_ATTEMPTS)))
		if (counted.affectedRows === 0) {
			throw new BadRequestException("Too many wrong codes. Ask for a new one.")
		}
		const digest = this.digest(id, code)
		if (!timingSafeEqual(Buffer.from(digest), Buffer.from(challenge.codeDigest))) {
			throw new BadRequestException("That code isn't right. Check the newest email.")
		}

		// Players signing in at the same time can deadlock at the default level. See GroupsService.
		return db.transaction(
			async (tx) => {
				const [consumed] = await tx
					.update(authChallenges)
					.set({ consumedAt: new Date() })
					.where(and(eq(authChallenges.id, id), isNull(authChallenges.consumedAt)))
				if (consumed.affectedRows === 0) {
					throw new BadRequestException("That code has been used. Ask for a new one.")
				}
				return work(tx, challenge.email)
			},
			{ isolationLevel: "read committed" },
		)
	}

	// Simultaneous requests can each pass this check. The small connection pool keeps that to a few
	// extra emails.
	private async checkLimits(email: string, ip: string, now: number): Promise<void> {
		const sameIp = eq(authChallenges.ip, ip)
		const sameIpAndEmail = and(sameIp, eq(authChallenges.email, email))
		const hourAgo = new Date(now - HOUR)
		const dayAgo = new Date(now - DAY)

		const byEmail = await this.countCodes(sameIpAndEmail, hourAgo)
		if (byEmail.latest && byEmail.latest.getTime() > now - RESEND_COOLDOWN) {
			throw tooManyRequests("Wait a minute before asking for another code.")
		}
		if (byEmail.sent >= MAX_CODES_PER_EMAIL_PER_HOUR) {
			throw tooManyRequests("Too many codes were sent to that address. Try again in an hour.")
		}
		if ((await this.countCodes(sameIp, hourAgo)).sent >= MAX_CODES_PER_HOUR) {
			throw tooManyRequests("Too many codes were sent from your network. Try again in an hour.")
		}
		// Without these, each new code would bring five more guesses, forever.
		if (
			(await this.countWrong(sameIpAndEmail, dayAgo)) >= MAX_WRONG_PER_EMAIL_PER_DAY ||
			(await this.countWrong(sameIp, dayAgo)) >= MAX_WRONG_PER_DAY
		) {
			throw tooManyRequests("Too many wrong codes were entered. Try again tomorrow.")
		}
	}

	private async countCodes(where: SQL | undefined, since: Date) {
		const [row] = await this.database.db
			.select({ sent: count(), latest: max(authChallenges.createdAt) })
			.from(authChallenges)
			.where(and(where, gt(authChallenges.createdAt, since)))
		return row
	}

	/** Counts attempts at codes that were never used, so a typo before the right code is forgiven. */
	private async countWrong(where: SQL | undefined, since: Date): Promise<number> {
		const [row] = await this.database.db
			.select({ wrong: sum(authChallenges.attempts) })
			.from(authChallenges)
			.where(and(where, gt(authChallenges.createdAt, since), isNull(authChallenges.consumedAt)))
		return Number(row.wrong)
	}

	// Keyed, because a plain hash of six digits is easily reversed.
	private digest(challengeId: string, code: string): string {
		return createHmac("sha256", this.secret).update(`${challengeId}:${code}`).digest("hex")
	}
}

function tooManyRequests(message: string): HttpException {
	return new HttpException({ message }, HttpStatus.TOO_MANY_REQUESTS)
}
