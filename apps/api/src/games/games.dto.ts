import { ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
	ArrayMaxSize,
	ArrayMinSize,
	IsArray,
	IsBoolean,
	IsIn,
	IsInt,
	IsISO8601,
	IsNumber,
	IsObject,
	IsString,
	IsUUID,
	isUUID,
	Length,
	Matches,
	Max,
	Min,
	ValidateBy,
	ValidateIf,
	ValidateNested,
} from "class-validator"

import type { CourseDto } from "../courses/courses.dto.js"
import { SingleLine } from "../single-line.js"

/** What a round keeps of its course. */
export type CourseSnapshot = Pick<CourseDto, "name" | "city" | "state" | "timeZone" | "tees">

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const TEAM_SIZES = [1, 2, 4] as const
const ENTRY_STATUSES = ["in", "waitlisted", "out"] as const

/** A rated tee, by its names in the round's course. */
export class TeeChoiceDto {
	@ApiProperty()
	@IsString({ message: "Choose a tee." })
	tee!: string

	@ApiProperty({ description: "Who the tee's rating is for, such as Men" })
	@IsString({ message: "Choose a tee." })
	rating!: string
}

export class CreateGameDto {
	@ApiProperty()
	@IsUUID(undefined, { message: "Choose a course." })
	courseId!: string

	@ApiProperty({
		description: "The first tee time where the course is, such as 2027-06-12T08:00",
	})
	@Matches(LOCAL_TIME, { message: "Choose the date and first tee time." })
	@IsISO8601({ strict: true }, { message: "Choose the date and first tee time." })
	startsAt!: string

	@ApiProperty({ type: Number, nullable: true, minimum: 2, maximum: 200 })
	@ValidateIf((_, value) => value !== null)
	@IsInt({ message: "Enter a player limit from 2 to 200." })
	@Min(2, { message: "Enter a player limit from 2 to 200." })
	@Max(200, { message: "Enter a player limit from 2 to 200." })
	playerLimit!: number | null

	@ApiProperty({
		type: String,
		nullable: true,
		description: "Like startsAt. If null, signup closes when the round starts",
	})
	@ValidateIf((_, value) => value !== null)
	@Matches(LOCAL_TIME, { message: "Choose the signup deadline." })
	@IsISO8601({ strict: true }, { message: "Choose the signup deadline." })
	signupDeadline!: string | null

	@ApiProperty({
		type: TeeChoiceDto,
		description: "Whose hole handicaps are used when one order has to cover everyone",
	})
	@Type(() => TeeChoiceDto)
	@IsObject({ message: "Choose a reference tee." })
	@ValidateNested()
	referenceTee!: TeeChoiceDto

	@ApiProperty({ enum: TEAM_SIZES, description: "1 when players don't play in teams" })
	@IsIn(TEAM_SIZES, { message: "Choose teams of two, teams of four, or no teams." })
	teamSize!: (typeof TEAM_SIZES)[number]
}

export class UpdateGameDto extends CreateGameDto {
	@ApiProperty({
		description: "Whether to copy the course again, to get changes made since it was chosen",
	})
	@IsBoolean()
	refreshCourse!: boolean

	@ApiProperty({ description: "The version that the changes were made to" })
	@IsInt()
	version!: number
}

export class ChangeOrganizerDto {
	@ApiProperty()
	@IsUUID(undefined, { message: "Choose a member of the group." })
	organizerId!: string
}

export class CancelGameDto {
	@ApiProperty({ description: "False reinstates the game" })
	@IsBoolean()
	cancelled!: boolean
}

export class AnswerDto {
	@ApiProperty({ enum: ["in", "out"] })
	@IsIn(["in", "out"], { message: "Answer in or out." })
	status!: "in" | "out"

	@ApiProperty({ type: TeeChoiceDto, nullable: true, description: "Needed to be in" })
	@ValidateIf((_, value) => value !== null)
	@Type(() => TeeChoiceDto)
	@IsObject({ message: "Choose a tee." })
	@ValidateNested()
	tee!: TeeChoiceDto | null

	@ApiProperty({ type: Number, nullable: true, description: "A plus handicap is negative" })
	@ValidateIf((_, value) => value !== null)
	@IsNumber({ maxDecimalPlaces: 1 }, { message: "Enter an index with one decimal, such as 12.3." })
	@Min(-10, { message: "Enter an index between +10 and 54." })
	@Max(54, { message: "Enter an index between +10 and 54." })
	handicapIndex!: number | null

	@ApiProperty({ description: "Only the player can change these, until the round starts" })
	@SingleLine()
	@Length(0, 200, { message: "Keep notes to 200 characters." })
	notes!: string
}

const SLOTS = {
	type: "array",
	items: { type: "string", nullable: true },
	minItems: 4,
	maxItems: 4,
	description:
		"Player IDs in playing order, with null for an empty slot. In teams of two, the first two are one team and the last two are the other",
} as const

export class PairingDto {
	@ApiProperty()
	id!: string

	@ApiProperty({ description: "The tee time, as an ISO 8601 time in UTC" })
	startsAt!: string

	@ApiProperty(SLOTS)
	slots!: (string | null)[]
}

export class PairingChangeDto {
	@ApiProperty({ type: String, nullable: true, description: "Null for a new pairing" })
	@ValidateIf((_, value) => value !== null)
	@IsUUID()
	id!: string | null

	@ApiProperty({ description: "The tee time where the course is, such as 08:10" })
	@Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Choose a tee time for each pairing." })
	time!: string

	@ApiProperty(SLOTS)
	@IsArray()
	@ArrayMinSize(4)
	@ArrayMaxSize(4)
	@ValidateBy(
		{
			name: "isSlot",
			validator: { validate: (value) => value === null || isUUID(value) },
		},
		{ each: true, message: "Choose players for the pairings." },
	)
	slots!: (string | null)[]
}

export class ChangePairingsDto {
	@ApiProperty({ type: [PairingChangeDto], description: "All of them. Any others are removed" })
	@Type(() => PairingChangeDto)
	@IsArray()
	@ArrayMaxSize(200)
	@ValidateNested({ each: true })
	pairings!: PairingChangeDto[]

	@ApiProperty({ description: "The pairingsVersion that the changes were made to" })
	@IsInt()
	version!: number
}

export class MakePairingsDto {
	@ApiProperty({ enum: ["random", "abcd"], description: "abcd is only for teams of four" })
	@IsIn(["random", "abcd"])
	method!: "random" | "abcd"

	@ApiProperty({ minimum: 1, maximum: 60, description: "Minutes between tee times" })
	@IsInt({ message: "Enter 1 to 60 minutes between tee times." })
	@Min(1, { message: "Enter 1 to 60 minutes between tee times." })
	@Max(60, { message: "Enter 1 to 60 minutes between tee times." })
	interval!: number

	@ApiProperty({ description: "The pairingsVersion that these replace" })
	@IsInt()
	version!: number
}

export class EntryDto {
	@ApiProperty()
	playerId!: string

	@ApiProperty()
	name!: string

	@ApiProperty({ enum: ENTRY_STATUSES })
	status!: (typeof ENTRY_STATUSES)[number]

	@ApiProperty({ type: Number, nullable: true, description: "A plus handicap is negative" })
	handicapIndex!: number | null

	@ApiProperty({
		type: TeeChoiceDto,
		nullable: true,
		description: "Null if the course was changed to one without the player's tee",
	})
	tee!: TeeChoiceDto | null

	@ApiProperty()
	notes!: string
}

export class RoundDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	courseId!: string

	@ApiProperty()
	courseName!: string

	@ApiProperty({ description: "An IANA name, for showing the times" })
	timeZone!: string

	@ApiProperty({ type: [TeeChoiceDto], description: "The rated tees that players can choose" })
	tees!: TeeChoiceDto[]

	@ApiProperty({ type: TeeChoiceDto })
	referenceTee!: TeeChoiceDto

	@ApiProperty({ description: "As an ISO 8601 time in UTC" })
	startsAt!: string

	@ApiProperty({ type: Number, nullable: true })
	playerLimit!: number | null

	@ApiProperty({ type: String, nullable: true, description: "As an ISO 8601 time in UTC" })
	signupDeadline!: string | null

	@ApiProperty({ description: "Whether players can still sign up by themselves" })
	signupOpen!: boolean

	@ApiProperty({
		type: [EntryDto],
		description: "Players who answered: in, then waitlisted, then out, each in signup order",
	})
	entries!: EntryDto[]

	@ApiProperty({ enum: TEAM_SIZES, description: "1 when players don't play in teams" })
	teamSize!: (typeof TEAM_SIZES)[number]

	@ApiProperty({ type: [PairingDto], description: "In order of tee time" })
	pairings!: PairingDto[]

	@ApiProperty()
	pairingsVersion!: number
}

export class GameDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty()
	organizerId!: string

	@ApiProperty({ description: "Whether this player can change the setup and other players" })
	canManage!: boolean

	@ApiProperty({ description: "Nobody can change a cancelled game or answer for it" })
	cancelled!: boolean

	@ApiProperty()
	version!: number

	@ApiProperty({ type: [RoundDto] })
	rounds!: RoundDto[]
}

export class GameSummaryDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty({ description: "As an ISO 8601 time in UTC" })
	startsAt!: string

	@ApiProperty({ description: "An IANA name, for showing the time" })
	timeZone!: string

	@ApiProperty({ description: "How many are in" })
	playerCount!: number

	@ApiProperty({ type: Number, nullable: true })
	playerLimit!: number | null

	@ApiProperty({ enum: ENTRY_STATUSES, nullable: true, description: "This player's own answer" })
	myStatus!: (typeof ENTRY_STATUSES)[number] | null

	@ApiProperty()
	cancelled!: boolean
}

/** A game that the player is in, for their home page. */
export class MyGameDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	groupId!: string

	@ApiProperty()
	groupName!: string

	@ApiProperty()
	name!: string

	@ApiProperty({ description: "The first tee time, as an ISO 8601 time in UTC" })
	startsAt!: string

	@ApiProperty({
		type: String,
		nullable: true,
		description: "The player's own tee time, as an ISO 8601 time in UTC. Null until they're paired",
	})
	teeTime!: string | null

	@ApiProperty({ description: "An IANA name, for showing the times" })
	timeZone!: string
}
