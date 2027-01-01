import Dexie, { type Table } from "dexie"

/** Strokes, or "X" for a hole that was picked up. */
export type HoleValue = number | "X"

export interface TrialScore {
	hole: number
	value: HoleValue
	savedAt: Date
}

// Separate from real scores, so it can be deleted with the trial.
const database = new Dexie("offline-trial")
database.version(1).stores({ scores: "hole" })
const scores: Table<TrialScore, number> = database.table("scores")

export const loadScores = () => scores.toArray()

/** Finishes only after the browser has stored the score. */
export async function saveScore(hole: number, value: HoleValue | undefined): Promise<void> {
	if (value === undefined) await scores.delete(hole)
	else await scores.put({ hole, value, savedAt: new Date() })
}

export const clearScores = () => scores.clear()
