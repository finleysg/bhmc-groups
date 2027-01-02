import { type Hole, type HoleScore, lowTotal, stableford } from "./totals.js"

/** What a leaderboard ranks by: strokes against par, with or without a handicap, or net Stableford points. */
export type Basis = "net" | "gross" | "points"

export interface Card {
	holes: Hole[]
	scores: HoleScore[]
	/** Null when it isn't known, which leaves only gross. */
	playingHandicap: number | null
}

export interface Standing {
	/** 1 for the leader, and the same for players who are tied. Null without a score. */
	place: number | null
	/**
	 * Strokes over or under par on the holes played, or points. Null before the first hole, without
	 * the handicap it needs, or when a pickup leaves no total.
	 */
	score: number | null
	/** How many holes are finished, including pickups. */
	thru: number
}

/**
 * Ranks players while they are still playing, in the order they were given. Par depends on the tee,
 * so give everyone the same holes for gross. Net and points need each player's own, and then no
 * adjustment for tees with different pars, because the scores are already against par.
 */
export function standings(cards: Card[], basis: Basis): Standing[] {
	const scores = cards.map((card) => currentScore(card, basis))
	const isBetter = (a: number, b: number) => (basis === "points" ? a > b : a < b)
	return cards.map((card, i) => {
		const score = scores[i]
		return {
			place:
				score === null
					? null
					: 1 + scores.filter((other) => other !== null && isBetter(other, score)).length,
			score,
			thru: card.scores.filter((score) => score !== "unplayed").length,
		}
	})
}

function currentScore({ holes, scores, playingHandicap }: Card, basis: Basis): number | null {
	const handicap = basis === "gross" ? 0 : playingHandicap
	if (handicap === null || scores.every((score) => score === "unplayed")) return null
	if (basis === "points") return stableford(holes, scores, handicap).total
	if (scores.includes("pickup")) return null
	const par = holes.reduce((sum, hole, i) => sum + (scores[i] === "unplayed" ? 0 : hole.par), 0)
	return lowTotal(holes, scores, handicap).total - par
}
