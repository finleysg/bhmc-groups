/** How far a time zone is ahead of UTC at a moment, in milliseconds. */
function offset(time: number, timeZone: string): number {
	// This locale writes 2027-06-12 08:00:00, which can be read back as if it were UTC.
	const local = new Date(time).toLocaleString("sv-SE", { timeZone })
	return Date.parse(`${local.replace(" ", "T")}Z`) - time
}

/** The moment when clocks in the time zone show a time such as 2027-06-12T08:00. */
export function fromLocalTime(local: string, timeZone: string): Date {
	const asUtc = Date.parse(`${local}:00Z`)
	// The second look is for times close to when clocks change.
	const guess = asUtc - offset(asUtc, timeZone)
	return new Date(asUtc - offset(guess, timeZone))
}

/** The date where the time zone is, such as 2027-06-12. */
export const localDate = (date: Date, timeZone: string): string =>
	date.toLocaleDateString("sv-SE", { timeZone })

/** A date such as Sat Jun 12. */
export function shortDate(date: Date, timeZone: string): string {
	return date
		.toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" })
		.replace(",", "")
}
