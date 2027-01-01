import { ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
	ArrayMaxSize,
	ArrayMinSize,
	ArrayUnique,
	IsIn,
	IsInt,
	IsNumber,
	IsOptional,
	IsString,
	IsUUID,
	Length,
	Matches,
	Max,
	Min,
	ValidateNested,
} from "class-validator"

import { SingleLine } from "../single-line.js"

/** One for each US time zone that keeps different time. */
export const TIME_ZONES = [
	"America/New_York",
	"America/Chicago",
	"America/Denver",
	"America/Phoenix",
	"America/Los_Angeles",
	"America/Anchorage",
	"Pacific/Honolulu",
] as const
export type TimeZone = (typeof TIME_ZONES)[number]

// These also get items that aren't valid, because all the checks on a property run together.
const byName = (item?: { name?: unknown }) => String(item?.name).toLowerCase()
const byStrokeIndex = (hole?: Partial<HoleDto>) => hole?.strokeIndex

export class HoleDto {
	@ApiProperty({ minimum: 3, maximum: 6 })
	@IsInt({ message: "Each hole needs a par from 3 to 6." })
	@Min(3, { message: "Each hole needs a par from 3 to 6." })
	@Max(6, { message: "Each hole needs a par from 3 to 6." })
	par!: number

	@ApiProperty({
		minimum: 1,
		maximum: 18,
		description: "The hole's handicap. 1 is the first to get a stroke",
	})
	@IsInt({ message: "Each hole needs a handicap from 1 to 18." })
	@Min(1, { message: "Each hole needs a handicap from 1 to 18." })
	@Max(18, { message: "Each hole needs a handicap from 1 to 18." })
	strokeIndex!: number
}

export class RatingSetDto {
	@ApiProperty({ description: "Who the ratings are for, such as Men" })
	@SingleLine()
	@Length(1, 30, { message: "Say who each rating is for, up to 30 characters." })
	name!: string

	@ApiProperty({ minimum: 40, maximum: 90 })
	@IsNumber({ maxDecimalPlaces: 1 }, { message: "Enter a course rating such as 71.3." })
	@Min(40, { message: "Enter a course rating between 40 and 90." })
	@Max(90, { message: "Enter a course rating between 40 and 90." })
	courseRating!: number

	@ApiProperty({ minimum: 55, maximum: 155 })
	@IsInt({ message: "Enter a slope between 55 and 155." })
	@Min(55, { message: "Enter a slope between 55 and 155." })
	@Max(155, { message: "Enter a slope between 55 and 155." })
	slope!: number

	@ApiProperty({ type: [HoleDto], minItems: 18, maxItems: 18, description: "In playing order" })
	@Type(() => HoleDto)
	@ValidateNested({ each: true })
	@ArrayMinSize(18, { message: "Enter all 18 holes." })
	@ArrayMaxSize(18, { message: "Enter all 18 holes." })
	@ArrayUnique(byStrokeIndex, { message: "Use each hole handicap from 1 to 18 once." })
	holes!: HoleDto[]
}

export class TeeDto {
	@ApiProperty()
	@SingleLine()
	@Length(1, 30, { message: "Enter a name for each tee, up to 30 characters." })
	name!: string

	@ApiProperty({ type: [RatingSetDto], minItems: 1, maxItems: 4 })
	@Type(() => RatingSetDto)
	@ValidateNested({ each: true })
	@ArrayMinSize(1, { message: "Each tee needs a rating." })
	@ArrayMaxSize(4, { message: "A tee can have up to 4 ratings." })
	@ArrayUnique(byName, { message: "Two ratings for the same tee can't have the same name." })
	ratingSets!: RatingSetDto[]
}

class CourseDefinitionDto {
	@ApiProperty()
	@SingleLine()
	@Length(1, 60, { message: "Enter a name for the course, up to 60 characters." })
	name!: string

	@ApiProperty()
	@SingleLine()
	@Length(1, 60, { message: "Enter the course's city, up to 60 characters." })
	city!: string

	@ApiProperty({ description: "Two capital letters" })
	@Matches(/^[A-Z]{2}$/, { message: "Enter the course's state as two letters, such as MN." })
	state!: string

	@ApiProperty({ enum: TIME_ZONES })
	@IsIn(TIME_ZONES, { message: "Choose the course's time zone." })
	timeZone!: TimeZone

	@ApiProperty({ type: [TeeDto], minItems: 1, maxItems: 20 })
	@Type(() => TeeDto)
	@ValidateNested({ each: true })
	@ArrayMinSize(1, { message: "Add at least one tee." })
	@ArrayMaxSize(20, { message: "A course can have up to 20 tees." })
	@ArrayUnique(byName, { message: "Two tees can't have the same name." })
	tees!: TeeDto[]
}

export class CreateCourseDto extends CourseDefinitionDto {
	@ApiProperty({ description: "The group whose members can change the course" })
	@IsUUID(undefined, { message: "Choose one of your groups." })
	groupId!: string

	@ApiProperty({
		type: String,
		required: false,
		description: "The course in the directory that this one was filled in from",
	})
	@IsOptional()
	@IsString()
	directoryId?: string
}

export class UpdateCourseDto extends CourseDefinitionDto {
	@ApiProperty({ description: "The version that the changes were made to" })
	@IsInt()
	version!: number
}

export class CourseSummaryDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	name!: string

	@ApiProperty()
	city!: string

	@ApiProperty()
	state!: string

	@ApiProperty({
		type: String,
		nullable: true,
		description:
			"The group that can change the course. Null if the player isn't in it, because outsiders can't know that a group exists",
	})
	groupName!: string | null
}

export class CourseDto extends CourseDefinitionDto {
	@ApiProperty()
	id!: string

	@ApiProperty({ type: String, nullable: true, description: "As in CourseSummaryDto" })
	groupName!: string | null

	@ApiProperty()
	version!: number
}
