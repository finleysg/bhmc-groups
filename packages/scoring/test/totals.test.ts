import { describe, expect, test } from "vitest"
import { type HoleScore, lowTotal, stableford } from "../src/index.js"

const pars = [4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const strokeIndexes = [7, 11, 17, 1, 5, 13, 15, 9, 3, 8, 2, 18, 12, 4, 14, 16, 6, 10]
const holes = pars.map((par, i) => ({ par, strokeIndex: strokeIndexes[i] }))

// The expected results were worked out separately from this package, by dealing strokes out to
// the holes one at a time.
const rounds = [
	{
		player: "a 14 handicap",
		handicap: 14,
		scores: [5, 6, 3, 6, 5, 4, 4, 5, 5, 5, 6, 4, 5, 5, 4, 3, 7, 6],
		gross: 88,
		net: 74,
		points: 34,
	},
	{
		player: "a +2 handicap",
		handicap: -2,
		scores: [4, 4, 3, 4, 4, 3, 3, 5, 4, 4, 5, 2, 4, 4, 4, 3, 4, 5],
		gross: 69,
		net: 71,
		points: 37,
	},
	{
		player: "a 30 handicap",
		handicap: 30,
		scores: [6, 7, 5, 8, 6, 5, 4, 8, 9, 6, 7, 4, 7, 6, 5, 5, 6, 8],
		gross: 112,
		net: 82,
		points: 27,
	},
]

describe.each(rounds)("a full round by $player", ({ handicap, scores, gross, net, points }) => {
	test("low total", () => {
		expect(lowTotal(holes, scores, 0)).toEqual({ total: gross, complete: true })
		expect(lowTotal(holes, scores, handicap)).toEqual({ total: net, complete: true })
	})

	test("Stableford", () => {
		expect(stableford(holes, scores, handicap)).toEqual({ total: points, complete: true })
	})
})

test.each([
	["triple bogey", 8, 0],
	["double bogey", 7, 0],
	["bogey", 6, 1],
	["par", 5, 2],
	["birdie", 4, 3],
	["eagle", 3, 4],
	["albatross", 2, 5],
	["four under", 1, 6],
])("Stableford points for a %s", (_, score, points) => {
	expect(stableford([{ par: 5, strokeIndex: 1 }], [score], 0).total).toBe(points)
})

test.each([0, -1, 4.5, NaN])("a score of %d is refused", (score) => {
	expect(() => lowTotal(holes, [score], 0)).toThrow(RangeError)
	expect(() => stableford(holes, [score], 0)).toThrow(RangeError)
})

describe("holes without a number", () => {
	// Hole 1 is a net par worth 2 points for the 14 handicap, on a gross 5.
	const withFirstHole = (score: HoleScore) => [score, ...rounds[0].scores.slice(1)]

	test("a pickup leaves no finished low total but finishes a Stableford round", () => {
		const scores = withFirstHole("pickup")
		expect(lowTotal(holes, scores, 0)).toEqual({ total: 83, complete: false })
		expect(lowTotal(holes, scores, 14)).toEqual({ total: 70, complete: false })
		expect(stableford(holes, scores, 14)).toEqual({ total: 32, complete: true })
	})

	test("an unplayed hole leaves both unfinished", () => {
		const scores = withFirstHole("unplayed")
		expect(lowTotal(holes, scores, 14)).toEqual({ total: 70, complete: false })
		expect(stableford(holes, scores, 14)).toEqual({ total: 32, complete: false })
	})
})
