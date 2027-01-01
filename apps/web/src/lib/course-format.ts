import type { Course } from "@/lib/api"

export const TIME_ZONES: Record<Course["timeZone"], string> = {
	"America/New_York": "Eastern",
	"America/Chicago": "Central",
	"America/Denver": "Mountain",
	"America/Phoenix": "Arizona",
	"America/Los_Angeles": "Pacific",
	"America/Anchorage": "Alaska",
	"Pacific/Honolulu": "Hawaii",
}

/** The states that are in one time zone. In the others, the player has to choose. */
const STATES: [Course["timeZone"], string][] = [
	["America/New_York", "CT DC DE GA MA MD ME NC NH NJ NY OH PA RI SC VA VT WV"],
	["America/Chicago", "AL AR IA IL LA MN MO MS OK WI"],
	["America/Denver", "CO MT NM UT WY"],
	["America/Los_Angeles", "CA NV WA"],
	["Pacific/Honolulu", "HI"],
]

export function timeZoneOf(state: string): Course["timeZone"] | undefined {
	return STATES.find(([, states]) => states.split(" ").includes(state))?.[0]
}

/** Par with its two halves, which is how a scorecard shows it. */
export function formatPar(holes: { par: number | null }[]): string {
	const sum = (part: typeof holes) => part.reduce((total, { par }) => total + (par ?? 0), 0)
	return `Par ${sum(holes)} (${sum(holes.slice(0, 9))} out, ${sum(holes.slice(9))} in)`
}

/** Reads a number typed in full, such as "71.3". Returns undefined unless it is in the range. */
function parseNumber(text: string, pattern: RegExp, min: number, max: number): number | undefined {
	const trimmed = text.trim()
	const value = Number(trimmed)
	return pattern.test(trimmed) && value >= min && value <= max ? value : undefined
}

export const parseCourseRating = (text: string) => parseNumber(text, /^\d{2}(\.\d?)?$/, 40, 90)
export const parseSlope = (text: string) => parseNumber(text, /^\d{2,3}$/, 55, 155)
export const parseStrokeIndex = (text: string) => parseNumber(text, /^\d{1,2}$/, 1, 18)

/** What is wrong with the holes as filled in so far, in playing order. */
export function holesError(
	holes: { par: number | null; strokeIndex: string }[],
): string | undefined {
	const noPar = holes.findIndex(({ par }) => par === null)
	if (noPar !== -1) return `Choose a par for hole ${noPar + 1}.`
	const values = holes.map(({ strokeIndex }) => parseStrokeIndex(strokeIndex))
	const invalid = values.indexOf(undefined)
	if (invalid !== -1) return `Hole ${invalid + 1} needs a handicap from 1 to 18.`
	const repeat = values.findIndex((value, i) => values.indexOf(value) !== i)
	if (repeat === -1) return undefined
	const first = values.indexOf(values[repeat])
	return `Holes ${first + 1} and ${repeat + 1} both have handicap ${values[repeat]}.`
}
