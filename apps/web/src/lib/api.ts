import createClient from "openapi-fetch"

import type { components, paths } from "./api-types"

export const api = createClient<paths>()

export type Profile = components["schemas"]["ProfileDto"]

export const OFFLINE_MESSAGE = "We couldn't reach the server. Check your connection and try again."

/** What to tell the player about a failed request. */
export function errorMessage(error: { message?: string } | undefined): string {
	return error?.message ?? "Something went wrong. Try again."
}
