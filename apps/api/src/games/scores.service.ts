import { randomUUID } from "node:crypto"

import { BadRequestException, ConflictException, Injectable } from "@nestjs/common"
import { and, asc, eq } from "drizzle-orm"

import { DatabaseService, type Transaction } from "../database/database.service.js"
import { holeScores, roundEntries, rounds, scorecards, scoreChanges } from "../database/schema.js"
import { lockAsMember } from "../groups/groups.service.js"
import {
	checkManages,
	checkNotCancelled,
	findGame,
	gameNotFound,
	GamesService,
} from "./games.service.js"
import type { ChangeScoreDto, HoleScoreDto, HoleValue, ScoreboardDto } from "./scores.dto.js"

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1)

@Injectable()
export class ScoresService {
	constructor(
		private readonly database: DatabaseService,
		private readonly games: GamesService,
	) {}

	async read(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
	): Promise<ScoreboardDto> {
		const game = await this.games.read(groupId, gameId, userId)
		const round = game.rounds.find(({ id }) => id === roundId)
		if (!round) throw gameNotFound()
		const { db } = this.database
		const [{ course }] = await db
			.select({ course: rounds.course })
			.from(rounds)
			.where(eq(rounds.id, roundId))
		const scores = await db
			.select({ playerId: roundEntries.userId, score: holeScores })
			.from(holeScores)
			.innerJoin(scorecards, eq(scorecards.id, holeScores.cardId))
			.innerJoin(roundEntries, eq(roundEntries.id, scorecards.entryId))
			.where(eq(roundEntries.roundId, roundId))
			.orderBy(asc(holeScores.hole))
		return {
			game,
			tees: course.tees,
			cards: round.entries
				.filter(({ status }) => status === "in")
				.map(({ playerId }) => {
					const card = scores.filter((row) => row.playerId === playerId)
					return {
						playerId,
						// A player has no card until their first score.
						scores: card.length > 0 ? card.map(({ score }) => toScore(score)) : HOLES.map(unplayed),
					}
				}),
		}
	}

	async change(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
		{ id, playerId, hole, value, version }: ChangeScoreDto,
	): Promise<HoleScoreDto> {
		// See GroupsService for the lock and the isolation level.
		return this.database.db.transaction(
			async (tx) => {
				await lockAsMember(tx, groupId, userId)
				const game = await findGame(tx, groupId, gameId)
				await checkManages(tx, game, userId)
				checkNotCancelled(game)
				const cardId = await findOrAddCard(tx, gameId, roundId, playerId)

				const [earlier] = (await tx.select().from(scoreChanges).where(eq(scoreChanges.id, id))) as (
					typeof scoreChanges.$inferSelect | undefined
				)[]
				if (earlier) {
					if (earlier.cardId !== cardId || earlier.hole !== hole) {
						throw new BadRequestException("That change was already used for another score.")
					}
					return toScore(earlier)
				}

				const thisHole = and(eq(holeScores.cardId, cardId), eq(holeScores.hole, hole))
				const [row] = await tx.select().from(holeScores).where(thisHole)
				const current = toScore(row)
				if (current.value === value) return current
				if (current.version !== version) {
					throw new ConflictException(
						"Someone else changed that score first. Check it, and change it again if it's wrong.",
					)
				}
				const next = { ...fromValue(value), version: version + 1 }
				await tx.update(holeScores).set(next).where(thisHole)
				await tx.insert(scoreChanges).values({
					id,
					cardId,
					hole,
					...next,
					changedBy: userId,
					byOrganizer: game.organizerId === userId,
					createdAt: new Date(),
				})
				return toScore(next)
			},
			{ isolationLevel: "read committed" },
		)
	}
}

/** The card of a player who is in. It gets all of its holes when it is added. */
async function findOrAddCard(
	tx: Transaction,
	gameId: string,
	roundId: string,
	playerId: string,
): Promise<string> {
	const [entry] = (await tx
		.select({ id: roundEntries.id, cardId: scorecards.id })
		.from(roundEntries)
		.innerJoin(rounds, eq(rounds.id, roundEntries.roundId))
		.leftJoin(scorecards, eq(scorecards.entryId, roundEntries.id))
		.where(
			and(
				eq(rounds.id, roundId),
				eq(rounds.gameId, gameId),
				eq(roundEntries.userId, playerId),
				eq(roundEntries.status, "in"),
			),
		)) as ({ id: string; cardId: string | null } | undefined)[]
	if (!entry) throw new ConflictException("That player isn't in this game.")
	if (entry.cardId) return entry.cardId
	const cardId = randomUUID()
	await tx.insert(scorecards).values({ id: cardId, entryId: entry.id })
	await tx
		.insert(holeScores)
		.values(HOLES.map((hole) => ({ cardId, hole, ...fromValue("unplayed"), version: 0 })))
	return cardId
}

type Row = Pick<typeof holeScores.$inferSelect, "status" | "strokes" | "version">

const unplayed = (): HoleScoreDto => ({ value: "unplayed", version: 0 })

const toScore = ({ status, strokes, version }: Row): HoleScoreDto => ({
	value: status === "strokes" ? strokes! : status,
	version,
})

const fromValue = (value: HoleValue): Pick<Row, "status" | "strokes"> =>
	typeof value === "number"
		? { status: "strokes", strokes: value }
		: { status: value, strokes: null }
