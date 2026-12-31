import { describe, expect, test } from "vitest"
import { courseHandicap, playingHandicap, roundHandicap, strokesOnHole } from "../src/index.js"

const even = { courseRating: 72, slope: 113, par: 72 }

test.each([
	["a typical index", 14.2, { courseRating: 71.3, slope: 131, par: 72 }, 15.761947],
	["a plus index", -2.4, { courseRating: 70.6, slope: 125, par: 72 }, -4.054867],
	["a high index", 28.7, { courseRating: 73.9, slope: 138, par: 72 }, 36.949558],
])("the course handicap keeps its fraction for %s", (_, index, tee, expected) => {
	expect(courseHandicap(index, tee)).toBeCloseTo(expected, 6)
})

describe("playing handicap", () => {
	test.each([
		["15.76 at 100%", 14.2, { courseRating: 71.3, slope: 131, par: 72 }, 100, 16],
		// Rounding to 16 first would give 15.2, and rounding down would give 14.
		["15.76 at 95%", 14.2, { courseRating: 71.3, slope: 131, par: 72 }, 95, 15],
		["9.5 rounds up", 10, even, 95, 10],
		["8.5 rounds up", 10, even, 85, 9],
		["-1.5 rounds up, toward zero", -1.5, even, 100, -1],
		["-9.5 rounds up, toward zero", -10, even, 95, -9],
		["-0.5 is a plain zero", -0.5, even, 100, 0],
		// In floating point 72.1 - 72 is slightly under 0.1.
		["0.4 + (72.1 - 72) is exactly .5", 0.4, { courseRating: 72.1, slope: 113, par: 72 }, 100, 1],
		// Rules of Handicapping, Appendix C/3: a +4 player in four-ball plays off +3.
		["+4 at 85%", -4, even, 85, -3],
		["36.95 at 100%", 28.7, { courseRating: 73.9, slope: 138, par: 72 }, 100, 37],
	])("%s", (_, index, tee, allowance, expected) => {
		expect(playingHandicap(courseHandicap(index, tee), allowance)).toBe(expected)
	})

	test("a player on a higher-par tee gets the difference in full, after the allowance", () => {
		expect(playingHandicap(10, 85, 2)).toBe(11)
	})
})

test("a course handicap is displayed as a whole number", () => {
	expect(roundHandicap(15.761947)).toBe(16)
})

describe("strokes on a hole", () => {
	test.each([
		{ handicap: 0, one: [], two: [], back: [] },
		{ handicap: 1, one: [1], two: [], back: [] },
		{ handicap: 20, one: range(3, 18), two: [1, 2], back: [] },
		{ handicap: 36, one: [], two: range(1, 18), back: [] },
		{ handicap: -2, one: [], two: [], back: [17, 18] },
	])("handicap $handicap", ({ handicap, one, two, back }) => {
		const holesGetting = (strokes: number) =>
			range(1, 18).filter((strokeIndex) => strokesOnHole(handicap, strokeIndex) === strokes)
		expect(holesGetting(1)).toEqual(one)
		expect(holesGetting(2)).toEqual(two)
		expect(holesGetting(-1)).toEqual(back)
	})

	test.each([17.5, -2.5, NaN])("an unrounded handicap of %d is refused", (handicap) => {
		expect(() => strokesOnHole(handicap, 1)).toThrow(RangeError)
	})

	test("a round's strokes always add up to the handicap", () => {
		for (let handicap = -10; handicap <= 54; handicap++) {
			const strokes = range(1, 18).map((strokeIndex) => strokesOnHole(handicap, strokeIndex))
			expect(strokes.reduce((sum, n) => sum + n)).toBe(handicap)
		}
	})
})

function range(from: number, to: number) {
	return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}
