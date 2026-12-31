import { ApiProperty } from "@nestjs/swagger"

/** The part of an error response that is shown to players. */
export class ErrorDto {
	@ApiProperty()
	message!: string
}
