import { ApiProperty } from "@nestjs/swagger"
import { IsBooleanString, IsISO8601, IsOptional, Length, Matches } from "class-validator"

import { SingleLine } from "../single-line.js"

export class SearchDirectoryDto {
	@ApiProperty({ description: "Part of the name of the club, course, or city" })
	@SingleLine()
	@Length(3, 100, { message: "Type at least 3 letters of the course's name." })
	query!: string

	@ApiProperty({
		type: Boolean,
		required: false,
		description: "Whether to ask the outside directory even if saved courses match",
	})
	@IsOptional()
	@IsBooleanString()
	more?: string
}

export class OpenDirectoryCourseDto {
	@ApiProperty({ description: "From the search result. Tells whether the saved course is current" })
	// Exactly as the search sends it. ISO 8601 also allows forms that Date can't read, such as
	// 2026-W01, and an unreadable time would never count as saved already.
	@Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
	@IsISO8601({ strict: true })
	updatedAt!: string
}

export class DirectorySummaryDto {
	@ApiProperty()
	id!: string

	@ApiProperty({ description: "The club's name, then the course's if it is different" })
	name!: string

	@ApiProperty()
	city!: string

	@ApiProperty({ description: "As the directory has it, so not always two letters" })
	state!: string

	@ApiProperty({ description: "When the directory last changed the course, as an ISO 8601 time" })
	updatedAt!: string
}

export class DirectorySearchDto {
	@ApiProperty({ type: [DirectorySummaryDto] })
	courses!: DirectorySummaryDto[]

	@ApiProperty({ description: "Whether searching again with `more` could find others" })
	hasMore!: boolean
}

// A group's course can't have gaps, but the directory's can. Null is for the player to fill in.

export class DirectoryHoleDto {
	@ApiProperty({ type: Number, nullable: true })
	par!: number | null

	@ApiProperty({ type: Number, nullable: true })
	strokeIndex!: number | null
}

export class DirectoryRatingSetDto {
	@ApiProperty()
	name!: string

	@ApiProperty({ type: Number, nullable: true })
	courseRating!: number | null

	@ApiProperty({ type: Number, nullable: true })
	slope!: number | null

	@ApiProperty({ type: [DirectoryHoleDto], description: "Always 18" })
	holes!: DirectoryHoleDto[]
}

export class DirectoryTeeDto {
	@ApiProperty()
	name!: string

	@ApiProperty({ type: [DirectoryRatingSetDto] })
	ratingSets!: DirectoryRatingSetDto[]
}

export class DirectoryCourseDto extends DirectorySummaryDto {
	@ApiProperty({ type: [DirectoryTeeDto], description: "Only tees with 18 holes, longest first" })
	tees!: DirectoryTeeDto[]
}
