import { Body, ConflictException, Controller, Get, HttpCode, Ip, Post, Put } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiNoContentResponse,
	ApiOkResponse,
	ApiServiceUnavailableResponse,
	ApiTooManyRequestsResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"
import { and, eq, ne } from "drizzle-orm"

import { EmailCodeDto, EmailDto } from "../auth/auth.dto.js"
import { CodesService } from "../auth/codes.service.js"
import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { DatabaseService } from "../database/database.service.js"
import { users } from "../database/schema.js"
import { ErrorDto } from "../error.dto.js"
import { ProfileDto, toProfile, UpdateProfileDto } from "./profile.dto.js"

@Controller("profile")
@ApiUnauthorizedResponse({ type: ErrorDto })
export class ProfileController {
	constructor(
		private readonly database: DatabaseService,
		private readonly codes: CodesService,
	) {}

	@Get()
	@ApiOkResponse({ type: ProfileDto })
	async read(@CurrentSession() { userId }: Session): Promise<ProfileDto> {
		const [user] = await this.database.db.select().from(users).where(eq(users.id, userId))
		return toProfile(user)
	}

	@Put()
	@ApiOkResponse({ type: ProfileDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	async update(
		@CurrentSession() session: Session,
		@Body() changes: UpdateProfileDto,
	): Promise<ProfileDto> {
		await this.database.db.update(users).set(changes).where(eq(users.id, session.userId))
		return this.read(session)
	}

	/** Sends a code to a new address, to prove the player can read it. */
	@Post("email/code")
	@HttpCode(204)
	@ApiNoContentResponse()
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiTooManyRequestsResponse({ type: ErrorDto })
	@ApiServiceUnavailableResponse({ type: ErrorDto })
	async sendEmailCode(
		@CurrentSession() { userId }: Session,
		@Body() { email }: EmailDto,
		@Ip() ip: string,
	): Promise<void> {
		await this.codes.send(email, ip, userId)
	}

	@Put("email")
	@ApiOkResponse({ type: ProfileDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	async changeEmail(
		@CurrentSession() session: Session,
		@Body() { email, code }: EmailCodeDto,
	): Promise<ProfileDto> {
		await this.codes.redeem(email, code, session.userId, async (tx) => {
			const [taken] = await tx
				.select({ id: users.id })
				.from(users)
				.where(and(eq(users.email, email), ne(users.id, session.userId)))
			// Only said to someone who has just proved the address is theirs.
			if (taken) throw new ConflictException("Another account already uses that address.")
			await tx.update(users).set({ email }).where(eq(users.id, session.userId))
		})
		return this.read(session)
	}
}
