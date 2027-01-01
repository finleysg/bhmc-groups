import type { directoryCourses } from "../database/schema.js"
import type { DirectoryTeeDto } from "./directory.dto.js"

export type DirectoryCourse = typeof directoryCourses.$inferSelect
export type DirectorySummary = Omit<DirectoryCourse, "tees">

// Nothing in the directory's answers is taken for granted, because they differ from its documentation
// and courses have gaps.

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : [])
const text = (value: unknown, maxLength: number) =>
	typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, maxLength).trim() : ""
/** A number in the range, or null. */
const number = (value: unknown, min: number, max: number) =>
	typeof value === "number" && value >= min && value <= max ? value : null
const integer = (value: unknown, min: number, max: number) =>
	Number.isInteger(value) ? number(value, min, max) : null

/** Course IDs in the directory. The letters i, l, o, and u aren't used. */
export const DIRECTORY_ID = /^[0-9a-hjkmnp-tv-z]{8}$/

/** Reads a search's answer. Returns undefined if it isn't one. */
export function readSearch(body: unknown): DirectorySummary[] | undefined {
	if (!isObject(body) || !Array.isArray(body.courses)) return undefined
	return list(body.courses).flatMap((course) => readSummary(course) ?? [])
}

/** Reads the answer to a request for one course. Returns undefined if it isn't one. */
export function readCourse(body: unknown): DirectoryCourse | undefined {
	if (!isObject(body)) return undefined
	// The documentation leaves out the outer object.
	const course = isObject(body.course) ? body.course : body
	const summary = readSummary(course)
	return summary && isObject(course.tees) ? { ...summary, tees: readTees(course.tees) } : undefined
}

function readSummary(course: Json): DirectorySummary | undefined {
	const { id, updated_at } = course
	const updatedAt = new Date(typeof updated_at === "string" ? updated_at : NaN)
	const clubName = text(course.club_name, 150)
	const courseName = text(course.course_name, 150)
	if (typeof id !== "string" || !DIRECTORY_ID.test(id)) return undefined
	if (isNaN(updatedAt.getTime()) || !(clubName || courseName)) return undefined
	const location = isObject(course.location) ? course.location : {}
	return {
		id,
		clubName,
		courseName,
		city: text(location.city, 60),
		state: text(location.state, 60),
		updatedAt,
	}
}

/** The directory lists men's and women's tees apart. This puts the ratings of each tee together. */
function readTees(tees: Json): DirectoryTeeDto[] {
	const rated = [
		...list(tees.male).map((tee) => ({ tee, ratedFor: "Men" })),
		...list(tees.female).map((tee) => ({ tee, ratedFor: "Women" })),
	].filter(({ tee }) => list(tee.holes).length === 18)
	const yards = (tee: Json) => number(tee.total_yards, 0, 20_000) ?? 0
	// Sorting keeps men before women on the same tee, because they have the same length.
	rated.sort((a, b) => yards(b.tee) - yards(a.tee))

	const byName = new Map<string, DirectoryTeeDto>()
	for (const { tee, ratedFor } of rated) {
		const name = text(tee.tee_name, 30)
		const merged = byName.get(name.toLowerCase()) ?? { name, ratingSets: [] }
		byName.set(name.toLowerCase(), merged)
		const courseRating = number(tee.course_rating, 40, 90)
		merged.ratingSets.push({
			name: ratedFor,
			courseRating: courseRating === null ? null : Math.round(courseRating * 10) / 10,
			slope: integer(tee.slope_rating, 55, 155),
			holes: list(tee.holes).map((hole) => ({
				par: integer(hole.par, 3, 6),
				strokeIndex: integer(hole.handicap, 1, 18),
			})),
		})
	}
	return [...byName.values()]
}
