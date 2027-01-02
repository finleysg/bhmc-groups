import type { TeeChoice } from "@/lib/api"

/** A time where the course is, such as "Sat, Jun 12, 2027, 8:00 AM". */
export const formatTime = (time: string, timeZone: string) =>
	new Date(time).toLocaleString("en-US", {
		timeZone,
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	})

/** A tee time where the course is, such as "8:10 AM". */
export const formatTeeTime = (time: string, timeZone: string) =>
	new Date(time).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" })

/** A time where the course is, as a date and time box needs it: 2027-06-12T08:00. */
export const toTimeInput = (time: string, timeZone: string) =>
	// This locale writes 2027-06-12 08:00:00.
	new Date(time).toLocaleString("sv-SE", { timeZone }).slice(0, 16).replace(" ", "T")

export const formatTee = ({ tee, rating }: TeeChoice) => `${tee} (${rating})`

export const formatPlayers = (players: number, limit: number | null) =>
	limit === null ? `${players} in` : `${players} of ${limit} in`
