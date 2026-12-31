export const TEXT_SIZE_KEY = "bhmc-text-size"
export const TEXT_SIZES = ["standard", "larger", "largest"] as const
export type TextSize = (typeof TEXT_SIZES)[number]

export function parseTextSize(value: unknown): TextSize {
	return TEXT_SIZES.find((size) => size === value) ?? "standard"
}

export function applyTextSize(value: TextSize) {
	document.documentElement.dataset.textSize = value
	try {
		localStorage.setItem(TEXT_SIZE_KEY, value)
	} catch {
		// The preference still works for this visit when storage is unavailable.
	}
}
