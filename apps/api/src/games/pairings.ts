import { randomInt } from "node:crypto"

/** Players in playing order, with null for an empty slot. */
export type Slots<T> = (T | null)[]

/**
 * Puts players into pairings of up to four in the order they are given, one from each pairing at a
 * time, so that pairings differ by at most one player. Teams of two stay together, so there they
 * can differ by two.
 */
export function deal<T>(players: T[], teamSize: number): Slots<T>[] {
	const pairings = Array.from({ length: Math.ceil(players.length / 4) }, (): Slots<T> => [
		null,
		null,
		null,
		null,
	])
	// Teams of four are dealt one player at a time.
	const unit = teamSize === 2 ? 2 : 1
	players.forEach((player, i) => {
		const turn = Math.floor(i / unit)
		const slot = Math.floor(turn / pairings.length) * unit + (i % unit)
		pairings[turn % pairings.length][slot] = player
	})
	return pairings
}

/**
 * Teams of four with one player from each quarter of the field by index: the A players, then B, C,
 * and D. Teams that are short have no D player.
 */
export function abcd<T extends { handicapIndex: number }>(players: T[]): Slots<T>[] {
	const teams = Math.ceil(players.length / 4)
	// Shuffled first, so that players with the same index are equally likely to be in either tier.
	const ranked = shuffle(players).sort((a, b) => a.handicapIndex - b.handicapIndex)
	const tiers = [0, 1, 2, 3].map((tier) => ranked.slice(tier * teams, (tier + 1) * teams))
	return deal(tiers.flatMap(shuffle), 4)
}

export function shuffle<T>(items: readonly T[]): T[] {
	const shuffled = [...items]
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = randomInt(i + 1)
		;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
	}
	return shuffled
}
