import { Transform } from "class-transformer"

/** Trims a name and turns each run of spaces or line breaks into one space. */
export const SingleLine = () =>
	Transform(({ value }: { value: unknown }) =>
		typeof value === "string" ? value.trim().replace(/\s+/g, " ") : value,
	)
