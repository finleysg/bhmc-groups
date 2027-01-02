import createClient from "openapi-fetch"

import type { components, paths } from "./api-types"

export const api = createClient<paths>()

export type Profile = components["schemas"]["ProfileDto"]
export type Group = components["schemas"]["GroupDto"]
export type GroupSummary = components["schemas"]["GroupSummaryDto"]
export type Member = components["schemas"]["MemberDto"]
export type Course = components["schemas"]["CourseDto"]
export type CourseSummary = components["schemas"]["CourseSummaryDto"]
export type DirectoryCourse = components["schemas"]["DirectoryCourseDto"]
export type DirectorySearch = components["schemas"]["DirectorySearchDto"]
export type Game = components["schemas"]["GameDto"]
export type GameSummary = components["schemas"]["GameSummaryDto"]
export type MyGame = components["schemas"]["MyGameDto"]
export type Pairing = components["schemas"]["PairingDto"]
export type Round = components["schemas"]["RoundDto"]
export type Entry = components["schemas"]["EntryDto"]
export type TeeChoice = components["schemas"]["TeeChoiceDto"]
export type Hole = components["schemas"]["HoleDto"]
export type Scoreboard = components["schemas"]["ScoreboardDto"]
export type HoleScore = components["schemas"]["HoleScoreDto"]
export type ReceivedInvitation = components["schemas"]["ReceivedInvitationDto"]

export const OFFLINE_MESSAGE = "We couldn't reach the server. Check your connection and try again."

/** What to tell the player about a failed request. */
export function errorMessage(error: { message?: string } | undefined): string {
	return error?.message ?? "Something went wrong. Try again."
}
