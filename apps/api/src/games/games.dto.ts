import { ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
	IsBoolean,
	IsIn,
	IsInt,
	IsISO8601,
	IsNumber,
	IsObject,
	IsString,
	IsUUID,
	Length,
	Matches,
	Max,
	Min,
	ValidateIf,
	ValidateNested,
} from "class-validator"

import type { CourseDto } from "../courses/courses.dto.js"
import { SingleLine } from "../single-line.js"

/** What a round keeps of its course. */
export type CourseSnapshot = Pick<CourseDto, "name" | "city" | "state" | "timeZone" | "tees">

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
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
