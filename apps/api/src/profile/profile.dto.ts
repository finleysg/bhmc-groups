import { ApiProperty } from "@nestjs/swagger"
import { Transform } from "class-transformer"
import { IsBoolean, IsNumber, Length, Matches, Max, Min, ValidateIf } from "class-validator"

import type { users } from "../database/schema.js"

export class UpdateProfileDto {
	@ApiProperty()
	@Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
	@Length(1, 100, { message: "Enter your name, up to 100 characters." })
	name!: string

	@ApiProperty({ type: String, nullable: true, description: "Ten digits" })
	@ValidateIf((_, value) => value !== null)
	@Matches(/^\d{10}$/, { message: "Enter a ten-digit phone number." })
	phone!: string | null

	@ApiProperty({ type: Number, nullable: true, description: "A plus handicap is negative" })
	@ValidateIf((_, value) => value !== null)
	@IsNumber({ maxDecimalPlaces: 1 }, { message: "Enter an index with one decimal, such as 12.3." })
	@Min(-10, { message: "Enter an index between +10 and 54." })
	@Max(54, { message: "Enter an index between +10 and 54." })
	handicapIndex!: number | null

	@ApiProperty({ description: "Whether members of the player's groups can see their email" })
	@IsBoolean()
	shareEmail!: boolean

	@ApiProperty({ description: "Whether members of the player's groups can see their phone number" })
	@IsBoolean()
	sharePhone!: boolean
}

/** A player's own profile. Never return this to anyone else, because it ignores the share settings. */
export class ProfileDto {
	@ApiProperty()
	id!: string

	@ApiProperty()
	email!: string

	@ApiProperty({ type: String, nullable: true, description: "Null until the player adds it" })
	name!: string | null

	@ApiProperty({ type: String, nullable: true })
	phone!: string | null

	@ApiProperty({ type: Number, nullable: true, description: "A plus handicap is negative" })
	handicapIndex!: number | null

	@ApiProperty()
	shareEmail!: boolean

	@ApiProperty()
	sharePhone!: boolean
}

export function toProfile(user: typeof users.$inferSelect): ProfileDto {
	const { id, email, name, phone, handicapIndex, shareEmail, sharePhone } = user
	return { id, email, name, phone, handicapIndex, shareEmail, sharePhone }
}
