import { randomUUID } from "node:crypto"

import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, eq, gt, inArray, isNull, max, ne, sql } from "drizzle-orm"

import { CoursesService } from "../courses/courses.service.js"
import { DatabaseService, type Transaction } from "../database/database.service.js"
import {
	games,
	groups,
	memberships,
	pairings,
	roundEntries,
	rounds,
	users,
} from "../database/schema.js"
import { groupNotFound, isMember, lockAsMember } from "../groups/groups.service.js"
import { fillPlaces, hasPlace, OUT, signupIsOpen } from "./entries.js"
import type {
	AnswerDto,
	CourseSnapshot,
	CreateGameDto,
	GameDto,
	GameSummaryDto,
	MyGameDto,
	RoundDto,
	TeeChoiceDto,
	UpdateGameDto,
} from "./games.dto.js"
import { fromLocalTime, shortDate } from "./local-time.js"

// A round lasts most of a day, so today's game stays with the ones to come.
const DAY = 24 * 60 * 60_000

/**
 * Every change locks the group's row, as in GroupsService, so answers are handled one at a time and
 * membership can't end in the middle of one.
 */
@Injectable()
export class GamesService {
	constructor(
		private readonly database: DatabaseService,
		private readonly courses: CoursesService,
	) {}

	async list(groupId: string, userId: string): Promise<GameSummaryDto[]> {
		const { db } = this.database
		if (!(await isMember(db, groupId, userId))) throw groupNotFound()
		const rows = await db
			.select({
				id: games.id,
				name: games.name,
				startsAt: rounds.startsAt,
				timeZone: sql<string>`${rounds.course}->>'$.timeZone'`,
				playerLimit: rounds.playerLimit,
				cancelledAt: games.cancelledAt,
				playerCount: sql<number>`count(if(${roundEntries.status} = 'in', 1, null))`,
				myStatus: sql<
					GameSummaryDto["myStatus"]
				>`max(if(${roundEntries.userId} = ${userId}, ${roundEntries.status}, null))`,
			})
			.from(games)
			.innerJoin(rounds, and(eq(rounds.gameId, games.id), eq(rounds.number, 1)))
			.leftJoin(roundEntries, eq(roundEntries.roundId, rounds.id))
			.where(eq(games.groupId, groupId))
			.groupBy(games.id, rounds.id)
			.orderBy(asc(rounds.startsAt), asc(games.name))
		return rows.map(({ cancelledAt, startsAt, ...row }) => ({
			...row,
			startsAt: startsAt.toISOString(),
			cancelled: cancelledAt !== null,
		}))
	}

	/** The games to come, in all of the player's groups, that they are in. */
	async listMine(userId: string): Promise<MyGameDto[]> {
		const rows = await this.database.db
			.select({
				id: games.id,
				groupId: groups.id,
				groupName: groups.name,
				name: games.name,
				startsAt: rounds.startsAt,
				teeTime: pairings.startsAt,
				timeZone: sql<string>`${rounds.course}->>'$.timeZone'`,
			})
			.from(roundEntries)
			.innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
			.innerJoin(games, eq(games.id, rounds.gameId))
			.innerJoin(groups, eq(groups.id, games.groupId))
			.innerJoin(
				memberships,
				and(
					eq(memberships.groupId, groups.id),
					eq(memberships.userId, userId),
					isNull(memberships.endedAt),
				),
			)
			.leftJoin(pairings, eq(pairings.id, roundEntries.pairingId))
			.where(
				and(
					eq(roundEntries.userId, userId),
					eq(roundEntries.status, "in"),
					isNull(games.cancelledAt),
					gt(rounds.startsAt, new Date(Date.now() - DAY)),
				),
			)
			.orderBy(asc(rounds.startsAt), asc(games.name))
		return rows.map(({ startsAt, teeTime, ...row }) => ({
			...row,
			startsAt: startsAt.toISOString(),
			teeTime: teeTime?.toISOString() ?? null,
		}))
	}

	async read(groupId: string, gameId: string, userId: string): Promise<GameDto> {
		const { db } = this.database
		if (!(await isMember(db, groupId, userId))) throw groupNotFound()
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.groupId, groupId)))
		if (!game) throw gameNotFound()
		const gameRounds = await db
			.select()
			.from(rounds)
			.where(eq(rounds.gameId, gameId))
			.orderBy(asc(rounds.number))
		const entries = await db
			.select({ entry: roundEntries, name: users.name })
			.from(roundEntries)
			.innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
			.innerJoin(users, eq(users.id, roundEntries.userId))
			.where(eq(rounds.gameId, gameId))
			// The statuses are in the order they are declared in.
			.orderBy(asc(roundEntries.status), asc(roundEntries.sequence))
		const gamePairings = await db
			.select({ pairing: pairings })
			.from(pairings)
			.innerJoin(rounds, eq(rounds.id, pairings.roundId))
			.where(eq(rounds.gameId, gameId))
			.orderBy(asc(pairings.startsAt), asc(pairings.id))
		return {
			id: game.id,
			name: game.name,
			organizerId: game.organizerId,
			canManage:
				game.organizerId === userId ||
				entries.some(({ entry }) => entry.userId === userId && entry.status === "in"),
			cancelled: game.cancelledAt !== null,
			version: game.version,
			rounds: gameRounds.map((round) => ({
				...toRound(round),
				entries: entries
					.filter(({ entry }) => entry.roundId === round.id)
					.map(({ entry, name }) => ({
						playerId: entry.userId,
						// Joining a group needs a name.
						name: name!,
						status: entry.status,
						handicapIndex: entry.handicapIndex,
						tee: entry.tee && entry.rating ? { tee: entry.tee, rating: entry.rating } : null,
						notes: entry.notes,
					})),
				pairings: gamePairings
					.filter(({ pairing }) => pairing.roundId === round.id)
					.map(({ pairing: { id, startsAt } }) => ({
						id,
						startsAt: startsAt.toISOString(),
						slots: [0, 1, 2, 3].map(
							(slot) =>
								entries.find(({ entry }) => entry.pairingId === id && entry.slot === slot)?.entry
									.userId ?? null,
						),
					})),
			})),
		}
	}

	async create(groupId: string, userId: string, setup: CreateGameDto): Promise<GameDto> {
		const course = await this.snapshot(setup.courseId, userId)
		const round = toRow(setup, course)
		const id = randomUUID()
		await this.change(async (tx) => {
			await lockAsMember(tx, groupId, userId)
			checkStillToCome(round.startsAt)
			await tx.insert(games).values({
				id,
				groupId,
				name: await newName(tx, groupId, id, round),
				organizerId: userId,
				createdAt: new Date(),
			})
			await tx.insert(rounds).values({ id: randomUUID(), gameId: id, number: 1, ...round })
		})
		return this.read(groupId, id, userId)
	}

	async update(
		groupId: string,
		gameId: string,
		userId: string,
		setup: UpdateGameDto,
	): Promise<GameDto> {
		// Before the transaction, because it needs a connection of its own.
		const latest = await this.snapshot(setup.courseId, userId)
		await this.change(async (tx) => {
			await lockAsMember(tx, groupId, userId)
			const game = await findGame(tx, groupId, gameId)
			await checkManages(tx, game, userId)
			checkNotCancelled(game)
			if (game.version !== setup.version) {
				throw new ConflictException(
					"Someone else changed this game while you were editing it. Open it again to see their changes.",
				)
			}
			const [current] = await tx
				.select()
				.from(rounds)
				.where(and(eq(rounds.gameId, gameId), eq(rounds.number, 1)))
			const keepsCourse = setup.courseId === current.courseId && !setup.refreshCourse
			const round = toRow(setup, keepsCourse ? current.course : latest)
			// Only when it changes, so the rest of the setup can still be changed after play starts.
			const moved = round.startsAt.getTime() - current.startsAt.getTime()
			if (moved !== 0) {
				checkStillToCome(round.startsAt)
				// Every tee time moves with the first one.
				await tx
					.update(pairings)
					.set({ startsAt: sql`${pairings.startsAt} + interval ${moved * 1000} microsecond` })
					.where(eq(pairings.roundId, current.id))
				// So that changes started before the move are refused.
				await tx
					.update(rounds)
					.set({ pairingsVersion: current.pairingsVersion + 1 })
					.where(eq(rounds.id, current.id))
			}
			await tx.update(rounds).set(round).where(eq(rounds.id, current.id))
			await tx
				.update(games)
				.set({ name: await newName(tx, groupId, gameId, round), version: game.version + 1 })
				.where(eq(games.id, gameId))
			await clearMissingTees(tx, current.id, round.course)
			await fillPlaces(tx, { ...current, ...round })
		})
		return this.read(groupId, gameId, userId)
	}

	async changeOrganizer(
		groupId: string,
		gameId: string,
		userId: string,
		organizerId: string,
	): Promise<GameDto> {
		await this.change(async (tx) => {
			await lockAsOwner(tx, groupId, gameId, userId)
			if (!(await isMember(tx, groupId, organizerId))) throw notInGroup()
			await tx.update(games).set({ organizerId }).where(eq(games.id, gameId))
		})
		return this.read(groupId, gameId, userId)
	}

	/** Cancels a game, or reinstates it with the answers it had. */
	async cancel(
		groupId: string,
		gameId: string,
		userId: string,
		cancelled: boolean,
	): Promise<GameDto> {
		await this.change(async (tx) => {
			await lockAsOwner(tx, groupId, gameId, userId)
			await tx
				.update(games)
				.set({ cancelledAt: cancelled ? new Date() : null })
				.where(eq(games.id, gameId))
		})
		return this.read(groupId, gameId, userId)
	}

	async remove(groupId: string, gameId: string, userId: string): Promise<void> {
		await this.change(async (tx) => {
			const game = await lockAsOwner(tx, groupId, gameId, userId)
			if (!game.cancelledAt) {
				throw new ConflictException("Cancel the game first, so its players can see that it's off.")
			}
			const gameRounds = tx.select({ id: rounds.id }).from(rounds).where(eq(rounds.gameId, gameId))
			await tx.delete(roundEntries).where(inArray(roundEntries.roundId, gameRounds))
			await tx.delete(pairings).where(inArray(pairings.roundId, gameRounds))
			await tx.delete(rounds).where(eq(rounds.gameId, gameId))
			await tx.delete(games).where(eq(games.id, gameId))
		})
	}

	async answer(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
		playerId: string,
		answer: AnswerDto,
	): Promise<GameDto> {
		await this.change(async (tx) => {
			await lockAsMember(tx, groupId, userId)
			const game = await findGame(tx, groupId, gameId)
			const [round] = await tx
				.select()
				.from(rounds)
				.where(and(eq(rounds.id, roundId), eq(rounds.gameId, gameId)))
			if (!round) throw gameNotFound()
			const isSelf = playerId === userId
			if (!isSelf) {
				await checkManages(tx, game, userId)
				if (!(await isMember(tx, groupId, playerId))) throw notInGroup()
			}
			checkNotCancelled(game)

			const [entry] = (await tx
				.select()
				.from(roundEntries)
				.where(and(eq(roundEntries.roundId, roundId), eq(roundEntries.userId, playerId)))) as (
				typeof roundEntries.$inferSelect | undefined
			)[]
			// Notes are the player's own, and settled once play starts.
			const canWriteNotes = isSelf && new Date() < round.startsAt
			const notes = canWriteNotes ? answer.notes : (entry?.notes ?? "")

			if (answer.status === "out") {
				await save(tx, round, playerId, entry, { ...OUT, notes })
				await fillPlaces(tx, round)
				return
			}
			const tee = answer.tee && findTee(round.course, answer.tee)
			if (!tee) throw new BadRequestException("Choose a tee.")
			const status = entry?.status === "in" ? "in" : await place(tx, game, round, userId, entry)
			await save(tx, round, playerId, entry, {
				status,
				notes,
				handicapIndex: answer.handicapIndex,
				...tee,
			})
		})
		return this.read(groupId, gameId, userId)
	}

	private async snapshot(courseId: string, userId: string): Promise<CourseSnapshot> {
		const course = await this.courses.read(courseId, userId)
		const { name, city, state, timeZone, tees } = course
		return { name, city, state, timeZone, tees }
	}

	/** Runs a change in a transaction. See GroupsService for the isolation level. */
	private change(work: (tx: Transaction) => Promise<void>): Promise<void> {
		return this.database.db.transaction(work, { isolationLevel: "read committed" })
	}
}

export const gameNotFound = () => new NotFoundException("That game doesn't exist.")
const notInGroup = () => new BadRequestException("Choose a member of the group.")

type Game = typeof games.$inferSelect
type Round = typeof rounds.$inferSelect
type Entry = typeof roundEntries.$inferSelect

export async function findGame(tx: Transaction, groupId: string, gameId: string): Promise<Game> {
	const [game] = await tx
		.select()
		.from(games)
		.where(and(eq(games.id, gameId), eq(games.groupId, groupId)))
	if (!game) throw gameNotFound()
	return game
}

/** For what only the organizer and the group's creator can do. */
async function lockAsOwner(
	tx: Transaction,
	groupId: string,
	gameId: string,
	userId: string,
): Promise<Game> {
	const group = await lockAsMember(tx, groupId, userId)
	const game = await findGame(tx, groupId, gameId)
	if (game.organizerId !== userId && group.creatorId !== userId) {
		throw new ForbiddenException("Only the organizer or the group's creator can do that.")
	}
	return game
}

export function checkNotCancelled(game: Game): void {
	if (game.cancelledAt) throw new ConflictException("This game is cancelled.")
}

/** The organizer and everyone who is in can change a game. */
async function manages(tx: Transaction, game: Game, userId: string): Promise<boolean> {
	if (game.organizerId === userId) return true
	const entries = await tx
		.select({ id: roundEntries.id })
		.from(roundEntries)
		.innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
		.where(
			and(
				eq(rounds.gameId, game.id),
				eq(roundEntries.userId, userId),
				eq(roundEntries.status, "in"),
			),
		)
	return entries.length > 0
}

export async function checkManages(tx: Transaction, game: Game, userId: string): Promise<void> {
	if (!(await manages(tx, game, userId))) {
		throw new ForbiddenException("Only the organizer and players who are in can do that.")
	}
}

/** Decides whether a player who wants to be in gets a place or waits for one. */
async function place(
	tx: Transaction,
	game: Game,
	round: Round,
	userId: string,
	entry: Entry | undefined,
): Promise<"in" | "waitlisted"> {
	const isOpen = signupIsOpen(round)
	// After signup closes, those who manage the game decide who gets a free place.
	const canPlace = isOpen || (await manages(tx, game, userId))
	if (canPlace && (await hasPlace(tx, round))) return "in"
	if (isOpen || entry?.status === "waitlisted") return "waitlisted"
	throw canPlace
		? new ConflictException("The game is full. Raise the player limit or take someone out first.")
		: new ConflictException(
				"Signup has closed. Ask the organizer or a player who is in to add you.",
			)
}

async function save(
	tx: Transaction,
	round: Round,
	userId: string,
	entry: Entry | undefined,
	values: Partial<Entry> & Pick<Entry, "status" | "notes">,
): Promise<void> {
	if (entry && entry.status !== "out") {
		await tx.update(roundEntries).set(values).where(eq(roundEntries.id, entry.id))
		return
	}
	// New to the round, or back after being out, so behind everyone else.
	const [{ last }] = await tx
		.select({ last: max(roundEntries.sequence) })
		.from(roundEntries)
		.where(eq(roundEntries.roundId, round.id))
	const sequence = (last ?? 0) + 1
	await tx
		.insert(roundEntries)
		.values({ id: randomUUID(), roundId: round.id, userId, sequence, ...values })
		.onDuplicateKeyUpdate({ set: { ...values, sequence } })
}

/** The tee's names as the course has them, or undefined if it isn't there. */
function findTee(course: CourseSnapshot, { tee, rating }: TeeChoiceDto): TeeChoiceDto | undefined {
	return teeChoices(course).find((choice) => choice.tee === tee && choice.rating === rating)
}

const teeChoices = ({ tees }: CourseSnapshot): TeeChoiceDto[] =>
	tees.flatMap((tee) => tee.ratingSets.map(({ name }) => ({ tee: tee.name, rating: name })))

/** Players have to choose again when a changed course doesn't have their tee. */
async function clearMissingTees(tx: Transaction, roundId: string, course: CourseSnapshot) {
	const entries = await tx.select().from(roundEntries).where(eq(roundEntries.roundId, roundId))
	for (const { id, tee, rating } of entries) {
		if (!tee || !rating || findTee(course, { tee, rating })) continue
		await tx.update(roundEntries).set({ tee: null, rating: null }).where(eq(roundEntries.id, id))
	}
}

function checkStillToCome(startsAt: Date): void {
	if (startsAt <= new Date()) {
		throw new BadRequestException("Choose a first tee time that is still to come.")
	}
}

/** Checks a game's setup and turns it into its round. */
function toRow(setup: CreateGameDto, course: CourseSnapshot) {
	const startsAt = fromLocalTime(setup.startsAt, course.timeZone)
	const signupDeadline =
		setup.signupDeadline === null ? null : fromLocalTime(setup.signupDeadline, course.timeZone)
	if (signupDeadline && signupDeadline > startsAt) {
		throw new BadRequestException("The signup deadline can't be after the first tee time.")
	}
	const reference = findTee(course, setup.referenceTee)
	if (!reference) throw new BadRequestException("Choose a reference tee.")
	return {
		courseId: setup.courseId,
		course,
		referenceTee: reference.tee,
		referenceRating: reference.rating,
		startsAt,
		playerLimit: setup.playerLimit,
		signupDeadline,
		teamSize: setup.teamSize,
	}
}

/** A name such as "Bunker Hills, Sat Jun 12", with a number if the group has another like it. */
async function newName(
	tx: Transaction,
	groupId: string,
	gameId: string,
	{ course, startsAt }: Pick<Round, "course" | "startsAt">,
): Promise<string> {
	const base = `${course.name}, ${shortDate(startsAt, course.timeZone)}`
	for (let number = 1; ; number++) {
		const name = number === 1 ? base : `${base} (${number})`
		// In the database, because it ignores case and accents.
		const taken = await tx
			.select({ id: games.id })
			.from(games)
			.where(and(eq(games.groupId, groupId), eq(games.name, name), ne(games.id, gameId)))
		if (taken.length === 0) return name
	}
}

function toRound(round: Round): Omit<RoundDto, "entries" | "pairings"> {
	return {
		id: round.id,
		courseId: round.courseId,
		courseName: round.course.name,
		timeZone: round.course.timeZone,
		tees: teeChoices(round.course),
		referenceTee: { tee: round.referenceTee, rating: round.referenceRating },
		startsAt: round.startsAt.toISOString(),
		playerLimit: round.playerLimit,
		signupDeadline: round.signupDeadline?.toISOString() ?? null,
		signupOpen: signupIsOpen(round),
		teamSize: round.teamSize as RoundDto["teamSize"],
		pairingsVersion: round.pairingsVersion,
	}
}
