import { expect, test } from "vitest"

import { type Card, type HoleScore, standings } from "../src/index.js"

const pars = [4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const strokeIndexes = [7, 11, 17, 1, 5, 13, 15, 9, 3, 8, 2, 18, 12, 4, 14, 16, 6, 10]
const holes = pars.map((par, i) => ({ par, strokeIndex: strokeIndexes[i] }))

const card = (playingHandicap: number | null, scores: HoleScore[]): Card => ({
	holes,
	playingHandicap,
	scores: [...scores, ...Array<HoleScore>(18 - scores.length).fill("unplayed")],
})

// The same rounds as in totals.test.ts, on a par of 72.
const fourteen = card(14, [5, 6, 3, 6, 5, 4, 4, 5, 5, 5, 6, 4, 5, 5, 4, 3, 7, 6])
const plusTwo = card(-2, [4, 4, 3, 4, 4, 3, 3, 5, 4, 4, 5, 2, 4, 4, 4, 3, 4, 5])

test("finished rounds are ranked against par, or by points", () => {
	expect(standings([fourteen, plusTwo], "gross")).toEqual([
		{ place: 2, score: 16, thru: 18 },
		{ place: 1, score: -3, thru: 18 },
	])
	expect(standings([fourteen, plusTwo], "net")).toEqual([
		{ place: 2, score: 2, thru: 18 },
		{ place: 1, score: -1, thru: 18 },
	])
	expect(standings([fourteen, plusTwo], "points")).toEqual([
		{ place: 2, score: 34, thru: 18 },
		{ place: 1, score: 37, thru: 18 },
	])
})

test("players who are still out are ranked by the holes they have played", () => {
	// Hole 1 is a par 4 where a 14 gets a stroke, and hole 3 a par 3 where they don't.
	const afterOne = card(14, [4])
	const afterThree = card(14, [5, 6, 4])
	const evenAfterOne = card(0, [4])
	expect(standings([afterThree, evenAfterOne, afterOne, card(0, [])], "net")).toEqual([
		{ place: 3, score: 1, thru: 3 },
		{ place: 2, score: 0, thru: 1 },
		{ place: 1, score: -1, thru: 1 },
		{ place: null, score: null, thru: 0 },
	])
})

test("tied players share a place, and the next place is skipped", () => {
	const places = standings([card(0, [5]), card(0, [4]), card(0, [4])], "gross").map(
		({ place }) => place,
	)
	expect(places).toEqual([3, 1, 1])
})

test("a pickup leaves no total in strokes, but still earns points elsewhere", () => {
	const cards = [card(0, ["pickup", 5]), card(0, [6, 6])]
	for (const basis of ["gross", "net"] as const) {
		expect(standings(cards, basis)).toEqual([
			{ place: null, score: null, thru: 2 },
			{ place: 1, score: 3, thru: 2 },
		])
	}
	expect(standings(cards, "points")).toEqual([
		{ place: 1, score: 2, thru: 2 },
		{ place: 2, score: 1, thru: 2 },
	])
})

test("without a handicap, there is only gross", () => {
	const cards = [card(null, [4])]
	expect(standings(cards, "gross")[0]).toEqual({ place: 1, score: 0, thru: 1 })
	expect(standings(cards, "net")[0]).toEqual({ place: null, score: null, thru: 1 })
	expect(standings(cards, "points")[0]).toEqual({ place: null, score: null, thru: 1 })
})
