/** Shows an index the way golfers write it: a plus handicap is stored as a negative number. */
export function formatIndex(index: number | null): string {
	if (index === null) return ""
	return index < 0 ? `+${(-index).toFixed(1)}` : index.toFixed(1)
}

/** Reads an index typed as "12.3" or "+2.4". Returns null when empty, undefined when not valid. */
export function parseIndex(text: string): number | null | undefined {
	const trimmed = text.trim()
	if (!trimmed) return null
	if (!/^\+?(\d{1,2}(\.\d?)?|\.\d)$/.test(trimmed)) return undefined
	const value = Number(trimmed)
	const index = trimmed.startsWith("+") && value !== 0 ? -value : value
	return index >= -10 && index <= 54 ? index : undefined
}

export function formatPhone(phone: string | null): string {
	return phone ? `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}` : ""
}

/** Reads a US phone number however it is typed. Same results as parseIndex. */
export function parsePhone(text: string): string | null | undefined {
	if (!text.trim()) return null
	const digits = text.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")
	return digits.length === 10 ? digits : undefined
}
