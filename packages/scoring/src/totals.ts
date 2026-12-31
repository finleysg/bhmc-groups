import { strokesOnHole } from "./handicap.js"

export interface Hole {
	par: number
	strokeIndex: number
}

/** Gross strokes, a picked-up ball, or a hole with no score yet. */
export type HoleScore = number | "pickup" | "unplayed"

export interface Total {
	/** The total of the holes that count so far. */
	total: number
	/** Whether this is a finished result that can be ranked. */
	complete: boolean
}

/**
 * Total strokes. Pass a playing handicap of 0 for gross. A pickup or an unplayed hole leaves the
 * total incomplete.
 */
export function lowTotal(holes: Hole[], scores: HoleScore[], playingHandicap: number): Total {
	const result = { total: 0, complete: true }
	holes.forEach((hole, i) => {
		const score = scores[i]
		if (typeof score === "number") {
			result.total += netScore(score, hole, playingHandicap)
		} else {
			result.complete = false
		}
	})
	return result
}

/** Net Stableford points. A pickup scores no points but still completes the hole. */
export function stableford(holes: Hole[], scores: HoleScore[], playingHandicap: number): Total {
	const result = { total: 0, complete: true }
	holes.forEach((hole, i) => {
		const score = scores[i]
		if (typeof score === "number") {
			const net = netScore(score, hole, playingHandicap)
			result.total += Math.max(0, hole.par + 2 - net)
		} else if (score !== "pickup") {
			result.complete = false
		}
	})
	return result
}

function netScore(score: number, hole: Hole, playingHandicap: number): number {
	if (!Number.isInteger(score) || score < 1) {
		throw new RangeError(`A score must be a whole number of at least 1, not ${score}`)
	}
	return score - strokesOnHole(playingHandicap, hole.strokeIndex)
}
