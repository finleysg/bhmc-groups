import { randomUUID } from "node:crypto"

import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnModuleDestroy,
} from "@nestjs/common"
import { and, eq, lt, lte, sql } from "drizzle-orm"

import { DatabaseService, type Transaction } from "../database/database.service.js"
import { emailOutbox } from "../database/schema.js"
import { type Email, MailService } from "./mail.service.js"

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const CHECK_INTERVAL = 15 * SECOND
const BATCH_SIZE = 20
// Longer than sending can take. If the server stops partway, the email is tried again after this.
const LEASE = 5 * MINUTE
// With the delays below, this gives up after about 21 hours.
const MAX_ATTEMPTS = 12
const KEEP_FOR = 30 * 24 * HOUR

/** How long to wait after each failure: 2 minutes, then twice as long each time, up to 4 hours. */
const retryDelay = (attempts: number) => Math.min(2 ** attempts * MINUTE, 4 * HOUR)

/**
 * Sends email that nobody is waiting for, and keeps trying when the mail server is down. An email
 * can arrive twice if the server stops just after sending it.
 */
@Injectable()
export class OutboxService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = new Logger(OutboxService.name)
	private timer?: NodeJS.Timeout
	private running?: Promise<void>
	private again = false
	private stopped = false

	constructor(
		private readonly database: DatabaseService,
		private readonly mail: MailService,
	) {}

	onApplicationBootstrap(): void {
		this.timer = setInterval(() => void this.deliver(), CHECK_INTERVAL)
	}

	async onModuleDestroy(): Promise<void> {
		this.stopped = true
		clearInterval(this.timer)
		await this.running
	}

	/** Queues an email as part of a change. Call deliver() after the transaction to send it now. */
	async add(tx: Transaction, email: Email): Promise<void> {
		const now = new Date()
		await tx
			.insert(emailOutbox)
			.values({ id: randomUUID(), ...email, createdAt: now, nextAttemptAt: now })
	}

	/** Sends everything that is due. Never throws. */
	deliver(): Promise<void> {
		// If it is already running, it may have missed the newest email, so it looks again.
		this.again = true
		this.running ??= this.run()
		return this.running
	}

	private async run(): Promise<void> {
		try {
			while (this.again && !this.stopped) {
				this.again = false
				await this.sendDue()
			}
		} catch (error) {
			this.logger.error("The email queue could not be read", error)
		} finally {
			this.running = undefined
		}
	}

	private async sendDue(): Promise<void> {
		const { db } = this.database
		await db.delete(emailOutbox).where(lt(emailOutbox.createdAt, new Date(Date.now() - KEEP_FOR)))
		const due = await db
			.select()
			.from(emailOutbox)
			.where(lte(emailOutbox.nextAttemptAt, new Date()))
			.orderBy(emailOutbox.nextAttemptAt)
			.limit(BATCH_SIZE)
		if (due.length === BATCH_SIZE) this.again = true

		for (const email of due) {
			if (this.stopped) return
			await this.send(email)
		}
	}

	private async send(email: typeof emailOutbox.$inferSelect): Promise<void> {
		const { db } = this.database
		const thisEmail = eq(emailOutbox.id, email.id)
		// Another server may have taken it since it was read.
		const [claimed] = await db
			.update(emailOutbox)
			.set({
				attempts: sql`${emailOutbox.attempts} + 1`,
				nextAttemptAt: new Date(Date.now() + LEASE),
			})
			.where(and(thisEmail, lte(emailOutbox.nextAttemptAt, new Date())))
		if (claimed.affectedRows === 0) return

		try {
			await this.mail.send({ to: email.to, subject: email.subject, text: email.text })
		} catch (error) {
			const attempts = email.attempts + 1
			const givenUp = attempts >= MAX_ATTEMPTS
			// Only the error's code, because its message can contain the address.
			this.logger.error(
				`Email ${email.id} could not be sent (attempt ${attempts}${givenUp ? ", the last" : ""}): ${(error as { code?: string }).code}`,
			)
			await db
				.update(emailOutbox)
				.set({ nextAttemptAt: givenUp ? null : new Date(Date.now() + retryDelay(attempts)) })
				.where(thisEmail)
			return
		}
		await db.update(emailOutbox).set({ sentAt: new Date(), nextAttemptAt: null }).where(thisEmail)
	}
}
