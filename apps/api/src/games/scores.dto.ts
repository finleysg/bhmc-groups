import { ApiProperty } from "@nestjs/swagger"
import { IsInt, IsUUID, Max, Min, ValidateBy } from "class-validator"

import { TeeDto } from "../courses/courses.dto.js"
import { GameDto } from "./games.dto.js"

const MAX_STROKES = 18

/** Gross strokes, a picked-up ball, or a hole with no score yet. As HoleScore in packages/scoring. */
export type HoleValue = number | "pickup" | "unplayed"

const isHoleValue = (value: unknown) =>
	value === "pickup" ||
	value === "unplayed" ||
	(Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_STROKES)

const VALUE = {
	oneOf: [
		{ type: "integer", minimum: 1, maximum: MAX_STROKES },
		{ type: "string", enum: ["pickup", "unplayed"] },
	],
	description: "Gross strokes, or why there are none",
}

export class HoleScoreDto {
	@ApiProperty(VALUE)
	value!: HoleValue

	@ApiProperty({ description: "How many times this score has changed" })
	version!: number
}

export class ChangeScoreDto {
	@ApiProperty({ description: "A new UUID for each change. Keep it when sending a change again" })
	@IsUUID()
	id!: string

	@ApiProperty()
	@IsUUID()
	playerId!: string

	@ApiProperty({ minimum: 1, maximum: 18 })
	@IsInt()
	@Min(1)
	@Max(18)
	hole!: number

	@ApiProperty(VALUE)
	@ValidateBy(
		{ name: "isHoleValue", validator: { validate: isHoleValue } },
		{ message: `Enter 1 to ${MAX_STROKES} strokes, or a pickup.` },
	)
	value!: HoleValue

	@ApiProperty({ description: "The version of the score that the player saw when changing it" })
	@IsInt()
	version!: number
}

export class CardDto {
	@ApiProperty()
	playerId!: string

	@ApiProperty({ type: [HoleScoreDto], description: "All 18, in order" })
	scores!: HoleScoreDto[]
}

/** All that is needed to keep score and work out the leaderboard. */
export class ScoreboardDto {
	@ApiProperty({ type: GameDto })
	game!: GameDto

	@ApiProperty({ type: [TeeDto], description: "The tees of the round's own copy of its course" })
	tees!: TeeDto[]

	@ApiProperty({ type: [CardDto], description: "For each player who is in, in signup order" })
	cards!: CardDto[]
}
