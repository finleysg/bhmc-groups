// Plus handicaps are negative numbers throughout: an index of +2.4 is -2.4.

export interface TeeRating {
	courseRating: number
	slope: number
	par: number
}

/**
 * Rounds to a whole number with .5 going up, so 9.5 is 10 and -1.5 is -1.
 * Floating point can leave an exact .5 slightly under, as in 0.4 + (72.1 - 72), so that is
 * cleaned up first. No real handicap comes closer than 0.000004 to .5 without being .5.
 */
export function roundHandicap(value: number): number {
	// Adding 0 turns -0 into 0.
	return Math.round(Number(value.toFixed(9))) + 0
}

/** The unrounded course handicap (Rules of Handicapping, 6.1). Use roundHandicap to display it. */
export function courseHandicap(handicapIndex: number, tee: TeeRating): number {
	return (handicapIndex * tee.slope) / 113 + (tee.courseRating - tee.par)
}

/**
 * The whole number of strokes a player receives (Rules of Handicapping, 6.2).
 *
 * When players in a net stroke or match play game use tees with different pars, parDifference is
 * the par of this player's tee minus the lowest par in play. Leave it out for Stableford, which
 * already compares scores with par.
 */
export function playingHandicap(
	unroundedCourseHandicap: number,
	allowancePercent: number,
	parDifference = 0,
): number {
	return roundHandicap((unroundedCourseHandicap * allowancePercent) / 100) + parDifference
}

/**
 * Strokes received on one hole of an 18-hole round. Strokes go to stroke index 1 first and start
 * over after 18. A plus handicap gives strokes back from stroke index 18 down, as negatives.
 */
export function strokesOnHole(playingHandicap: number, strokeIndex: number): number {
	// An unrounded course handicap passed by mistake would quietly give the wrong strokes.
	if (!Number.isInteger(playingHandicap)) {
		throw new RangeError(`Playing handicap must be a whole number, not ${playingHandicap}`)
	}
	const everyHole = Math.floor(playingHandicap / 18)
	const extra = playingHandicap - everyHole * 18
	return everyHole + (strokeIndex <= extra ? 1 : 0)
}
