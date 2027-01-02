import { describe, expect, test } from "vitest"

import { abcd, deal, type Slots } from "../src/games/pairings.js"

const field = (size: number) =>
	// Every third player shares an index with the next.
	Array.from({ length: size }, (_, id) => ({ id, handicapIndex: id - (id % 3 === 1 ? 1 : 0) - 2 }))
const playersIn = <T>(slots: Slots<T>) => slots.filter((player) => player !== null)
const sizes = <T>(pairings: Slots<T>[]) => pairings.map((slots) => playersIn(slots).length)
const numbers = (count: number) => Array.from({ length: count }, (_, i) => i)

describe.each(numbers(17).map((i) => i + 8))("ABCD with %i players", (size) => {
	test("gives each team one player from each tier, and only D players are missing", () => {
		const players = field(size)
		const teams = Math.ceil(size / 4)
		// Several draws, because each is random.
		for (let draw = 0; draw < 50; draw++) {
			const pairings = abcd(players)
			expect(pairings).toHaveLength(teams)
			expect(
				pairings
					.flatMap(playersIn)
					.map(({ id }) => id)
					.sort((a, b) => a - b),
			).toEqual(numbers(size))

			const tiers = numbers(4).map((slot) =>
				pairings.map((slots) => slots[slot]).filter((player) => player !== null),
			)
			expect(tiers.map(({ length }) => length)).toEqual([teams, teams, teams, size - 3 * teams])
			for (let tier = 0; tier < 3; tier++) {
				const highest = Math.max(...tiers[tier].map(({ handicapIndex }) => handicapIndex))
				const lowest = Math.min(...tiers[tier + 1].map(({ handicapIndex }) => handicapIndex))
				expect(highest).toBeLessThanOrEqual(lowest)
			}
		}
	})
})

test("ABCD draws differ", () => {
	const draws = numbers(20).map(() => JSON.stringify(abcd(field(16))))
	expect(new Set(draws).size).toBeGreaterThan(1)
})

test.each([
	[1, 1, [1]],
	[1, 5, [3, 2]],
	[1, 9, [3, 3, 3]],
	[4, 10, [4, 3, 3]],
	// Teams of two aren't split, and a player without a partner joins another team.
	[2, 1, [1]],
	[2, 5, [3, 2]],
	[2, 6, [4, 2]],
	[2, 7, [4, 3]],
	[2, 9, [4, 3, 2]],
])("with teams of %i, %i players make pairings of %j", (teamSize, size, expected) => {
	const pairings = deal(numbers(size), teamSize)
	expect(sizes(pairings)).toEqual(expected)
	expect(
		pairings
			.flatMap(playersIn)
			.map(Number)
			.sort((a, b) => a - b),
	).toEqual(numbers(size))
	if (teamSize !== 2) return
	const teams = pairings.flatMap((slots) => [slots.slice(0, 2), slots.slice(2)]).map(playersIn)
	expect(teams.filter(({ length }) => length === 1)).toHaveLength(size % 2)
})
