import { and, asc, count, eq, gt, inArray } from "drizzle-orm"

import type { Transaction } from "../database/database.service.js"
import { games, roundEntries, rounds } from "../database/schema.js"

// Everything here needs the group's row to be locked first, as in GroupsService.

type Round = typeof rounds.$inferSelect

/** Whether players can still sign up by themselves, and the waitlist moves up by itself. */
export const signupIsOpen = ({ signupDeadline, startsAt }: Round) =>
	new Date() < (signupDeadline ?? startsAt)

/** What a player's entry becomes when they drop out. Their slot in a pairing stays empty. */
export const OUT = { status: "out", pairingId: null, slot: null } as const

export async function hasPlace(tx: Transaction, round: Round): Promise<boolean> {
	return (await placesLeft(tx, round)) > 0
}

async function placesLeft(tx: Transaction, round: Round): Promise<number> {
	if (round.playerLimit === null) return Infinity
	const [{ players }] = await tx
		.select({ players: count() })
		.from(roundEntries)
		.where(and(eq(roundEntries.roundId, round.id), eq(roundEntries.status, "in")))
	return round.playerLimit - players
}

/** Gives free places to the players who have waited longest. Does nothing once signup has closed. */
export async function fillPlaces(tx: Transaction, round: Round): Promise<void> {
	if (!signupIsOpen(round)) return
	const places = await placesLeft(tx, round)
	if (places <= 0) return
	const waiting = await tx
		.select({ id: roundEntries.id })
		.from(roundEntries)
		.where(and(eq(roundEntries.roundId, round.id), eq(roundEntries.status, "waitlisted")))
		.orderBy(asc(roundEntries.sequence))
	const next = waiting.slice(0, places).map(({ id }) => id)
	if (next.length === 0) return
	await tx.update(roundEntries).set({ status: "in" }).where(inArray(roundEntries.id, next))
}

/**
 * For a player whose membership has ended. They leave rounds that haven't started, and the group's
 * creator organizes their games. Rounds already played keep them.
 */
export async function leaveGames(
	tx: Transaction,
	groupId: string,
	userId: string,
	creatorId: string,
): Promise<void> {
	const upcoming = await tx
		.select({ round: rounds, entryId: roundEntries.id })
		.from(rounds)
		.innerJoin(games, eq(games.id, rounds.gameId))
		.innerJoin(
			roundEntries,
			and(eq(roundEntries.roundId, rounds.id), eq(roundEntries.userId, userId)),
		)
		.where(and(eq(games.groupId, groupId), gt(rounds.startsAt, new Date())))
	for (const { round, entryId } of upcoming) {
		await tx.update(roundEntries).set(OUT).where(eq(roundEntries.id, entryId))
		await fillPlaces(tx, round)
	}
	await tx
		.update(games)
		.set({ organizerId: creatorId })
		.where(and(eq(games.groupId, groupId), eq(games.organizerId, userId)))
}
