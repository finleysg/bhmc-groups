import { ApiProperty } from "@nestjs/swagger"
import { Transform } from "class-transformer"
import { IsEmail, IsUUID, Matches } from "class-validator"

export class EmailDto {
	@ApiProperty()
	@Transform(({ value }: { value: unknown }) =>
		typeof value === "string" ? value.trim().toLowerCase() : value,
	)
	// ASCII only. MySQL would match "josé@example.com" to the account of "jose@example.com".
	@Matches(/^[\x21-\x7e]+$/, { message: "Enter a valid email address." })
	@IsEmail({}, { message: "Enter a valid email address." })
	email!: string
}

export class ChallengeDto {
	@ApiProperty({ description: "Needed with the emailed code to use it" })
	@IsUUID()
	challengeId!: string
}

export class CodeDto extends ChallengeDto {
	@ApiProperty()
	@Matches(/^\d{6}$/, { message: "Enter the six digits from the email." })
	code!: string
}
