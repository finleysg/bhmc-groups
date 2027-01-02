import { randomUUID } from "node:crypto"

import { BadRequestException, ConflictException, Injectable } from "@nestjs/common"
import { and, asc, eq, inArray } from "drizzle-orm"

import { DatabaseService, type Transaction } from "../database/database.service.js"
import { pairings, roundEntries, rounds, users } from "../database/schema.js"
import { lockAsMember } from "../groups/groups.service.js"
import type { ChangePairingsDto, GameDto, MakePairingsDto } from "./games.dto.js"
import {
	checkManages,
	checkNotCancelled,
	findGame,
	gameNotFound,
	GamesService,
} from "./games.service.js"
import { fromLocalTime, localDate } from "./local-time.js"
import { abcd, deal, shuffle, type Slots } from "./pairings.js"

const MINUTE = 60_000

type Round = typeof rounds.$inferSelect

interface Player {
	entryId: string
	playerId: string
	name: string | null
	handicapIndex: number | null
}

interface NewPairing {
	/** Null for a new one. */
	id: string | null
	startsAt: Date
	slots: Slots<Player>
}

@Injectable()
export class PairingsService {
	constructor(
		private readonly database: DatabaseService,
		private readonly games: GamesService,
	) {}

	async change(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
		{ pairings: changes, version }: ChangePairingsDto,
	): Promise<GameDto> {
		return this.replace(groupId, gameId, roundId, userId, version, (round, players) => {
			const unpaired = new Map(players.map((player) => [player.playerId, player]))
			const take = (playerId: string) => {
				const player = unpaired.get(playerId)
				if (!player) {
					throw new ConflictException(
						"Each player has to be in the game, and in only one pairing. Open the pairings again to see who is in.",
					)
				}
				unpaired.delete(playerId)
				return player
			}
			const { timeZone } = round.course
			const date = localDate(round.startsAt, timeZone)
			return changes.map(({ id, time, slots }) => {
				const startsAt = fromLocalTime(`${date}T${time}`, timeZone)
				if (startsAt < round.startsAt) {
					throw new BadRequestException(
						"A pairing can't start before the first tee time. To start earlier, change the game's setup.",
					)
				}
				return { id, startsAt, slots: slots.map((id) => (id === null ? null : take(id))) }
			})
		})
	}

	async make(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
		{ method, interval, version }: MakePairingsDto,
	): Promise<GameDto> {
		return this.replace(groupId, gameId, roundId, userId, version, (round, players) => {
			if (players.length === 0) throw new BadRequestException("Nobody is in this game yet.")
			const arranged =
				method === "abcd" ? makeAbcd(round, players) : deal(shuffle(players), round.teamSize)
			return arranged.map((slots, i) => ({
				id: null,
				startsAt: new Date(round.startsAt.getTime() + i * interval * MINUTE),
				slots,
			}))
		})
	}

	/** Replaces a round's pairings with what `arrange` makes of the players who are in. */
	private async replace(
		groupId: string,
		gameId: string,
		roundId: string,
		userId: string,
		version: number,
		arrange: (round: Round, players: Player[]) => NewPairing[],
	): Promise<GameDto> {
		// See GroupsService for the lock and the isolation level.
		await this.database.db.transaction(
			async (tx) => {
				await lockAsMember(tx, groupId, userId)
				const game = await findGame(tx, groupId, gameId)
				const [round] = (await tx
					.select()
					.from(rounds)
					.where(and(eq(rounds.id, roundId), eq(rounds.gameId, gameId)))) as (Round | undefined)[]
				if (!round) throw gameNotFound()
				await checkManages(tx, game, userId)
				checkNotCancelled(game)
				if (round.pairingsVersion !== version) {
					throw new ConflictException(
						"Someone else changed the pairings meanwhile. Open them again to see their changes.",
					)
				}
				const players = await tx
					.select({
						entryId: roundEntries.id,
						playerId: roundEntries.userId,
						name: users.name,
						handicapIndex: roundEntries.handicapIndex,
					})
					.from(roundEntries)
					.innerJoin(users, eq(users.id, roundEntries.userId))
					.where(and(eq(roundEntries.roundId, roundId), eq(roundEntries.status, "in")))
					.orderBy(asc(roundEntries.sequence))
				await save(tx, roundId, arrange(round, players))
				await tx
					.update(rounds)
					.set({ pairingsVersion: version + 1 })
					.where(eq(rounds.id, roundId))
			},
			{ isolationLevel: "read committed" },
		)
		return this.games.read(groupId, gameId, userId)
	}
}

function makeAbcd(round: Round, players: Player[]): Slots<Player>[] {
	if (round.teamSize !== 4) throw new BadRequestException("ABCD pairings are for teams of four.")
	const withoutIndex = players.filter(({ handicapIndex }) => handicapIndex === null)
	if (withoutIndex.length > 0) {
		const names = withoutIndex.map(({ name }) => name).join(", ")
		throw new BadRequestException(`ABCD pairings need everyone's handicap index. Add: ${names}.`)
	}
	return abcd(players as (Player & { handicapIndex: number })[])
}

/** Pairings that stay keep their IDs. */
async function save(tx: Transaction, roundId: string, changes: NewPairing[]): Promise<void> {
	const existing = await tx
		.select({ id: pairings.id })
		.from(pairings)
		.where(eq(pairings.roundId, roundId))
	const unused = new Set(existing.map(({ id }) => id))
	// Everyone first, because no two players can have the same slot even for a moment.
	await tx
		.update(roundEntries)
		.set({ pairingId: null, slot: null })
		.where(eq(roundEntries.roundId, roundId))
	for (const { id, startsAt, slots } of changes) {
		const pairingId = id ?? randomUUID()
		if (id === null) {
			await tx.insert(pairings).values({ id: pairingId, roundId, startsAt })
		} else if (unused.delete(id)) {
			await tx.update(pairings).set({ startsAt }).where(eq(pairings.id, id))
		} else {
			throw new BadRequestException("One of those pairings doesn't exist.")
		}
		for (const [slot, player] of slots.entries()) {
			if (!player) continue
			await tx
				.update(roundEntries)
				.set({ pairingId, slot })
				.where(eq(roundEntries.id, player.entryId))
		}
	}
	if (unused.size > 0) await tx.delete(pairings).where(inArray(pairings.id, [...unused]))
}
