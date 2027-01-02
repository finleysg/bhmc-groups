import { useCallback, useEffect, useState } from "react"

import {
	type Basis,
	courseHandicap,
	type Hole,
	playingHandicap,
	type Standing,
	standings,
} from "scoring"

import {
	api,
	type Entry,
	errorMessage,
	type HoleScore,
	OFFLINE_MESSAGE,
	type Scoreboard,
	type TeeChoice,
} from "@/lib/api"

export type HoleValue = HoleScore["value"]

export interface RoundPath {
	groupId: string
	gameId: string
	roundId: string
}

/** A change to a score that the server hasn't accepted yet. */
export interface PendingScore {
	id: string
	playerId: string
	hole: number
	value: HoleValue
	version: number
	failed: boolean
}

const URL = "/api/groups/{groupId}/games/{gameId}/rounds/{roundId}/scores"
const POLL_INTERVAL = 4_000
// On a weak signal, a request can otherwise hang for minutes.
const TIMEOUT = 10_000

const isSameHole = (a: PendingScore, b: Pick<PendingScore, "playerId" | "hole">) =>
	a.playerId === b.playerId && a.hole === b.hole

/** Keeps a round's scores up to date while the page is visible, and saves changes to them. */
export function useScoreboard({ groupId, gameId, roundId }: RoundPath) {
	const [board, setBoard] = useState<Scoreboard>()
	const [updatedAt, setUpdatedAt] = useState<Date>()
	/** Why the last update failed. */
	const [failure, setFailure] = useState<string>()
	const [pending, setPending] = useState<PendingScore[]>([])
	/** Why the server refused a change. */
	const [refusal, setRefusal] = useState<string>()

	const refresh = useCallback(async () => {
		try {
			const { data, error } = await api.GET(URL, {
				params: { path: { groupId, gameId, roundId } },
				signal: AbortSignal.timeout(TIMEOUT),
			})
			if (!data) return setFailure(errorMessage(error))
			setBoard((current) => withNewerScores(data, current))
			setUpdatedAt(new Date())
			setFailure(undefined)
		} catch {
			setFailure(OFFLINE_MESSAGE)
		}
	}, [groupId, gameId, roundId])

	useEffect(() => {
		let timer: number | undefined
		let stopped = false
		async function poll() {
			await refresh()
			// Another one may have started meanwhile, when the page became visible.
			window.clearTimeout(timer)
			if (!stopped && !document.hidden) timer = window.setTimeout(() => void poll(), POLL_INTERVAL)
		}
		function onVisibilityChange() {
			window.clearTimeout(timer)
			if (!document.hidden) void poll()
		}
		void poll()
		document.addEventListener("visibilitychange", onVisibilityChange)
		return () => {
			stopped = true
			window.clearTimeout(timer)
			document.removeEventListener("visibilitychange", onVisibilityChange)
		}
	}, [refresh])

	async function send(change: PendingScore) {
		const { id, playerId, hole, value, version } = change
		const others = (list: PendingScore[]) => list.filter((other) => !isSameHole(other, change))
		const settle = (failed: boolean) =>
			setPending((list) => (failed ? [...others(list), { ...change, failed }] : others(list)))
		setRefusal(undefined)
		setPending((list) => [...others(list), { ...change, failed: false }])
		try {
			const { data, error, response } = await api.POST(URL, {
				params: { path: { groupId, gameId, roundId } },
				body: { id, playerId, hole, value, version },
				signal: AbortSignal.timeout(TIMEOUT),
			})
			if (data) {
				setBoard((current) => current && withScore(current, playerId, hole, data))
				settle(false)
			} else if (response.status >= 500) {
				settle(true)
			} else {
				// Sending it again wouldn't help, so show what the server has.
				setRefusal(errorMessage(error))
				await refresh()
				settle(false)
			}
		} catch {
			settle(true)
		}
	}

	return { board, updatedAt, failure, pending, refusal, refresh, send }
}

/** An update can have been on its way while a score was saved, so keep the newer of each score. */
function withNewerScores(board: Scoreboard, current?: Scoreboard): Scoreboard {
	return {
		...board,
		cards: board.cards.map((card) => {
			const known = current?.cards.find(({ playerId }) => playerId === card.playerId)
			return {
				...card,
				scores: card.scores.map((score, i) =>
					known && known.scores[i].version > score.version ? known.scores[i] : score,
				),
			}
		}),
	}
}

const withScore = (board: Scoreboard, playerId: string, hole: number, saved: HoleScore) => ({
	...board,
	cards: board.cards.map((card) =>
		card.playerId === playerId
			? {
					...card,
					scores: card.scores.map((score, i) =>
						i === hole - 1 && saved.version > score.version ? saved : score,
					),
				}
			: card,
	),
})

export const roundOf = ({ game }: Scoreboard, roundId: string) =>
	game.rounds.find(({ id }) => id === roundId)!

/** The rating and holes of a tee. */
const findRating = ({ tees }: Scoreboard, { tee, rating }: TeeChoice) =>
	tees.find(({ name }) => name === tee)?.ratingSets.find(({ name }) => name === rating)

export interface ScoredPlayer {
	id: string
	name: string
	/** From the player's own tee, or the reference tee if they have none. */
	holes: Hole[]
	scores: HoleScore[]
	/** The strokes they get over 18 holes. Null without a tee or an index. */
	handicap: number | null
}

/** Everyone who is in, in signup order. */
export function scoredPlayers(board: Scoreboard, roundId: string): ScoredPlayer[] {
	const { entries } = roundOf(board, roundId)
	return board.cards.map(({ playerId, scores }) => {
		const entry = entries.find((entry) => entry.playerId === playerId)!
		const rating = entry.tee && findRating(board, entry.tee)
		return {
			id: playerId,
			name: entry.name,
			holes: rating?.holes ?? referenceHoles(board, roundId),
			scores,
			handicap: rating ? handicapOf(entry, rating) : null,
		}
	})
}

export const referenceHoles = (board: Scoreboard, roundId: string): Hole[] =>
	// The server checks that the round's course has its reference tee.
	findRating(board, roundOf(board, roundId).referenceTee)!.holes

function handicapOf(
	{ handicapIndex }: Entry,
	{ courseRating, slope, holes }: { courseRating: number; slope: number; holes: Hole[] },
): number | null {
	if (handicapIndex === null) return null
	const par = holes.reduce((sum, hole) => sum + hole.par, 0)
	return playingHandicap(courseHandicap(handicapIndex, { courseRating, slope, par }), 100)
}

// More than any place.
const LAST = 1_000

/** Everyone who is in with their standing, leaders first and players without a score last. */
export function leaderboard(
	board: Scoreboard,
	roundId: string,
	basis: Basis,
): (ScoredPlayer & Standing)[] {
	const players = scoredPlayers(board, roundId)
	const gross = referenceHoles(board, roundId)
	const places = standings(
		players.map(({ holes, scores, handicap }) => ({
			holes: basis === "gross" ? gross : holes,
			scores: scores.map(({ value }) => value),
			playingHandicap: handicap,
		})),
		basis,
	)
	return players
		.map((player, i) => ({ ...player, ...places[i] }))
		.sort((a, b) => (a.place ?? LAST) - (b.place ?? LAST) || b.thru - a.thru)
}
