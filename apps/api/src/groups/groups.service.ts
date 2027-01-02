import { randomUUID } from "node:crypto"

import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	HttpStatus,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, count, desc, eq, gt, isNull, or } from "drizzle-orm"

import { DatabaseService, isDuplicate, type Transaction } from "../database/database.service.js"
import { groups, invitations, memberships, users } from "../database/schema.js"
import { requireEnv } from "../env.js"
import { leaveGames } from "../games/entries.js"
import { OutboxService } from "../mail/outbox.service.js"
import {
	type GroupDto,
	type GroupSummaryDto,
	type ReceivedInvitationDto,
	toMember,
} from "./groups.dto.js"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const INVITATION_LIFETIME = 30 * DAY
const RESEND_COOLDOWN = 10 * MINUTE
// Anyone can sign up, so this keeps the app from being used to send junk email.
const MAX_INVITATIONS_PER_DAY = 50
// From everyone together, so that many accounts can't flood one person.
const MAX_EMAILS_PER_ADDRESS_PER_DAY = 5

const pending = () => and(eq(invitations.status, "pending"), gt(invitations.expiresAt, new Date()))

/** Every change first locks the group's row, so changes to one group happen one at a time. */
@Injectable()
export class GroupsService {
	private readonly publicUrl = requireEnv("PUBLIC_URL")

	constructor(
		private readonly database: DatabaseService,
		private readonly outbox: OutboxService,
	) {}

	async list(userId: string): Promise<GroupSummaryDto[]> {
		const { db } = this.database
		const mine = db
			.select({ groupId: memberships.groupId })
			.from(memberships)
			.where(and(eq(memberships.userId, userId), isNull(memberships.endedAt)))
			.as("mine")
		return db
			.select({ id: groups.id, name: groups.name, memberCount: count() })
			.from(mine)
			.innerJoin(groups, eq(groups.id, mine.groupId))
			.innerJoin(memberships, and(eq(memberships.groupId, groups.id), isNull(memberships.endedAt)))
			.groupBy(groups.id, groups.name)
			.orderBy(asc(groups.name))
	}

	async read(groupId: string, userId: string): Promise<GroupDto> {
		const { db } = this.database
		const [group] = await db.select().from(groups).where(eq(groups.id, groupId))
		const members = await db
			.select({ user: users })
			.from(memberships)
			.innerJoin(users, eq(users.id, memberships.userId))
			.where(and(eq(memberships.groupId, groupId), isNull(memberships.endedAt)))
			.orderBy(asc(users.name), asc(users.id))
		if (!group || !members.some(({ user }) => user.id === userId)) throw groupNotFound()

		const sentInvitations = await db
			.select({ id: invitations.id, email: invitations.email })
			.from(invitations)
			.where(and(eq(invitations.groupId, groupId), eq(invitations.invitedBy, userId), pending()))
			.orderBy(asc(invitations.email))
		return {
			id: group.id,
			name: group.name,
			creatorId: group.creatorId,
			members: members.map(({ user }) => toMember(user)),
			sentInvitations,
		}
	}

	async create(userId: string, name: string): Promise<GroupDto> {
		const id = randomUUID()
		await this.change(async (tx) => {
			await namedUser(tx, userId)
			const now = new Date()
			try {
				await tx.insert(groups).values({ id, name, creatorId: userId, createdAt: now })
			} catch (error) {
				if (!isDuplicate(error)) throw error
				throw new ConflictException("Another group already has that name. Choose a different one.")
			}
			await tx.insert(memberships).values({ groupId: id, userId, joinedAt: now })
		})
		return this.read(id, userId)
	}

	/** Invites an address, or sends the email again if this member already invited it. */
	async invite(groupId: string, userId: string, email: string): Promise<GroupDto> {
		await this.change(async (tx) => {
			const group = await lockAsMember(tx, groupId, userId)
			const [member] = await tx
				.select({ id: users.id })
				.from(memberships)
				.innerJoin(users, eq(users.id, memberships.userId))
				.where(
					and(
						eq(memberships.groupId, groupId),
						isNull(memberships.endedAt),
						eq(users.email, email),
					),
				)
			// This confirms an address that the member may not share, but only to someone in the group who
			// already knows it. Hiding it would mean waiting for an answer that can't come.
			if (member) throw new ConflictException("That player is already in the group.")
			await checkInvitationLimits(tx, groupId, userId, email)

			const [{ today }] = await tx
				.select({ today: count() })
				.from(invitations)
				.where(
					and(eq(invitations.email, email), gt(invitations.createdAt, new Date(Date.now() - DAY))),
				)
			const mine = and(
				eq(invitations.groupId, groupId),
				eq(invitations.invitedBy, userId),
				eq(invitations.email, email),
				eq(invitations.status, "pending"),
			)
			await tx.update(invitations).set({ status: "cancelled" }).where(mine)
			const now = Date.now()
			await tx.insert(invitations).values({
				id: randomUUID(),
				groupId,
				email,
				invitedBy: userId,
				createdAt: new Date(now),
				expiresAt: new Date(now + INVITATION_LIFETIME),
			})
			// Still on their home page when they sign in, so strangers can't use up the limit to block a
			// real invitation.
			if (today >= MAX_EMAILS_PER_ADDRESS_PER_DAY) return
			const inviter = (await namedUser(tx, userId)).name.replace(/\s+/g, " ")
			await this.outbox.add(tx, {
				to: email,
				subject: `${inviter} invited you to ${group.name}`,
				text: `${inviter} invited you to join ${group.name} on BHMC Groups, where the group sets up its golf games and keeps score.\n\nTo answer, sign in with this email address (${email}):\n\n${this.publicUrl}\n\nThe invitation works for 30 days. If you don't want to join, you can ignore this email.\n`,
			})
		})
		void this.outbox.deliver()
		return this.read(groupId, userId)
	}

	async cancelInvitation(groupId: string, userId: string, id: string): Promise<GroupDto> {
		await this.change(async (tx) => {
			await lockAsMember(tx, groupId, userId)
			const [cancelled] = await tx
				.update(invitations)
				.set({ status: "cancelled" })
				.where(
					and(
						eq(invitations.id, id),
						eq(invitations.groupId, groupId),
						eq(invitations.invitedBy, userId),
						eq(invitations.status, "pending"),
					),
				)
			if (cancelled.affectedRows === 0) {
				throw new NotFoundException("That invitation was already answered or cancelled.")
			}
		})
		return this.read(groupId, userId)
	}

	async removeMember(groupId: string, userId: string, memberId: string): Promise<GroupDto> {
		await this.change(async (tx) => {
			const group = await lockAsMember(tx, groupId, userId)
			if (group.creatorId !== userId) {
				throw new ForbiddenException("Only the group's creator can remove members.")
			}
			if (memberId === userId) {
				throw new BadRequestException("To leave the group yourself, choose who takes over.")
			}
			if (!(await isMember(tx, groupId, memberId))) {
				throw new NotFoundException("That player isn't in the group any more.")
			}
			await endMembership(tx, groupId, memberId)
			await leaveGames(tx, groupId, memberId, group.creatorId)
		})
		return this.read(groupId, userId)
	}

	async leave(groupId: string, userId: string, successorId: string | null): Promise<void> {
		await this.change(async (tx) => {
			const group = await lockAsMember(tx, groupId, userId)
			await endMembership(tx, groupId, userId)

			const [{ remaining }] = await tx
				.select({ remaining: count() })
				.from(memberships)
				.where(and(eq(memberships.groupId, groupId), isNull(memberships.endedAt)))
			if (remaining === 0) {
				await tx.update(groups).set({ archivedAt: new Date() }).where(eq(groups.id, groupId))
				return
			}
			if (group.creatorId !== userId) {
				await leaveGames(tx, groupId, userId, group.creatorId)
				return
			}
			// The player's own membership has just ended, so this also refuses their own ID.
			if (!successorId || !(await isMember(tx, groupId, successorId))) {
				throw new BadRequestException("Choose a member to take over the group.")
			}
			await tx.update(groups).set({ creatorId: successorId }).where(eq(groups.id, groupId))
			await leaveGames(tx, groupId, userId, successorId)
		})
	}

	/** The groups that the player's current address is invited to. */
	async received(userId: string): Promise<ReceivedInvitationDto[]> {
		const inviters = this.database.db
			.select({ id: users.id, name: users.name })
			.from(users)
			.as("inviters")
		const rows = await this.database.db
			.select({ groupId: groups.id, groupName: groups.name, invitedBy: inviters.name })
			.from(users)
			.innerJoin(invitations, and(eq(invitations.email, users.email), pending()))
			.innerJoin(groups, and(eq(groups.id, invitations.groupId), isNull(groups.archivedAt)))
			.innerJoin(inviters, eq(inviters.id, invitations.invitedBy))
			// They may already be a member, if they were invited at another address and now use it.
			.leftJoin(
				memberships,
				and(
					eq(memberships.groupId, groups.id),
					eq(memberships.userId, users.id),
					isNull(memberships.endedAt),
				),
			)
			.where(and(eq(users.id, userId), isNull(memberships.userId)))
			.orderBy(desc(invitations.createdAt))
		// Several members can invite the same player. Show the newest for each group.
		const newest = rows.filter(
			(row, index) => rows.findIndex(({ groupId }) => groupId === row.groupId) === index,
		)
		// Sending an invitation needs a name.
		return newest.map((row) => ({ ...row, invitedBy: row.invitedBy! }))
	}

	async accept(groupId: string, userId: string): Promise<GroupDto> {
		await this.answer(groupId, userId, "accepted", async (tx) => {
			if (await isMember(tx, groupId, userId)) return
			const joinedAt = new Date()
			await tx
				.insert(memberships)
				.values({ groupId, userId, joinedAt })
				.onDuplicateKeyUpdate({ set: { joinedAt, endedAt: null } })
		})
		return this.read(groupId, userId)
	}

	async decline(groupId: string, userId: string): Promise<void> {
		await this.answer(groupId, userId, "declined")
	}

	/**
	 * Runs a change in a transaction. At MySQL's default isolation level, changes to different groups
	 * can deadlock, because updates also lock the gaps between index rows. The lock on the group's
	 * row already keeps changes to one group apart, so that level isn't needed.
	 */
	private change(work: (tx: Transaction) => Promise<void>): Promise<void> {
		return this.database.db.transaction(work, { isolationLevel: "read committed" })
	}

	/** Answers every invitation to the group that the player has. */
	private async answer(
		groupId: string,
		userId: string,
		status: "accepted" | "declined",
		work?: (tx: Transaction) => Promise<void>,
	): Promise<void> {
		await this.change(async (tx) => {
			const group = await lock(tx, groupId)
			const { email } = await namedUser(tx, userId)
			const [answered] = await tx
				.update(invitations)
				.set({ status })
				.where(and(eq(invitations.groupId, groupId), eq(invitations.email, email), pending()))
			if (!group || answered.affectedRows === 0) {
				throw new NotFoundException("That invitation has expired or was cancelled.")
			}
			await work?.(tx)
		})
	}
}

/** The same whether or not the group exists. */
export const groupNotFound = () => new NotFoundException("You're not in that group.")

async function lock(tx: Transaction, groupId: string) {
	const [group] = await tx
		.select()
		.from(groups)
		.where(and(eq(groups.id, groupId), isNull(groups.archivedAt)))
		.for("update")
	return group as typeof group | undefined
}

export async function lockAsMember(tx: Transaction, groupId: string, userId: string) {
	const group = await lock(tx, groupId)
	if (!group || !(await isMember(tx, groupId, userId))) throw groupNotFound()
	return group
}

export async function isMember(
	tx: Pick<Transaction, "select">,
	groupId: string,
	userId: string,
): Promise<boolean> {
	const rows = await tx
		.select({ userId: memberships.userId })
		.from(memberships)
		.where(
			and(
				eq(memberships.groupId, groupId),
				eq(memberships.userId, userId),
				isNull(memberships.endedAt),
			),
		)
	return rows.length > 0
}

/** Members see each other by name, so a player needs one before joining a group. */
async function namedUser(tx: Transaction, userId: string) {
	const [user] = await tx.select().from(users).where(eq(users.id, userId))
	if (!user.name) throw new BadRequestException("Add your name to your profile first.")
	return { ...user, name: user.name }
}

async function endMembership(tx: Transaction, groupId: string, userId: string): Promise<void> {
	await tx
		.update(memberships)
		.set({ endedAt: new Date() })
		.where(and(eq(memberships.groupId, groupId), eq(memberships.userId, userId)))
	// Nobody else can see the invitations they sent, and one to their own address would let them
	// straight back in.
	const [{ email }] = await tx
		.select({ email: users.email })
		.from(users)
		.where(eq(users.id, userId))
	await tx
		.update(invitations)
		.set({ status: "cancelled" })
		.where(
			and(
				eq(invitations.groupId, groupId),
				eq(invitations.status, "pending"),
				or(eq(invitations.invitedBy, userId), eq(invitations.email, email)),
			),
		)
}

async function checkInvitationLimits(
	tx: Transaction,
	groupId: string,
	userId: string,
	email: string,
): Promise<void> {
	const mineSince = (time: number) =>
		and(eq(invitations.invitedBy, userId), gt(invitations.createdAt, new Date(time)))
	const [recent] = await tx
		.select({ id: invitations.id })
		.from(invitations)
		.where(
			and(
				mineSince(Date.now() - RESEND_COOLDOWN),
				eq(invitations.groupId, groupId),
				eq(invitations.email, email),
			),
		)
		.limit(1)
	if (recent) {
		throw tooManyRequests("You just invited that address. Wait ten minutes to send it again.")
	}
	const [{ sent }] = await tx
		.select({ sent: count() })
		.from(invitations)
		.where(mineSince(Date.now() - DAY))
	if (sent >= MAX_INVITATIONS_PER_DAY) {
		throw tooManyRequests("You've sent a lot of invitations today. Try again tomorrow.")
	}
}

function tooManyRequests(message: string): HttpException {
	return new HttpException({ message }, HttpStatus.TOO_MANY_REQUESTS)
}
