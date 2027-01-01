import { randomUUID } from "node:crypto"

import { Body, Controller, Delete, HttpCode, Ip, Post, Res } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiNoContentResponse,
	ApiOkResponse,
	ApiServiceUnavailableResponse,
	ApiTooManyRequestsResponse,
} from "@nestjs/swagger"
import { eq, sql } from "drizzle-orm"
import type { Response } from "express"

import { users } from "../database/schema.js"
import { ErrorDto } from "../error.dto.js"
import { ProfileDto, toProfile } from "../profile/profile.dto.js"
import { ChallengeDto, CodeDto, EmailDto } from "./auth.dto.js"
import { CodesService } from "./codes.service.js"
import { CurrentSession, Public } from "./guards.js"
import { type Session, SessionsService } from "./sessions.service.js"

@Controller("auth")
export class AuthController {
	constructor(
		private readonly codes: CodesService,
		private readonly sessions: SessionsService,
	) {}

	/** Answers the same whether or not the address has an account. */
	@Public()
	@Post("code")
	@HttpCode(200)
	@ApiOkResponse({ type: ChallengeDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiTooManyRequestsResponse({ type: ErrorDto })
	@ApiServiceUnavailableResponse({ type: ErrorDto })
	async sendCode(@Body() { email }: EmailDto, @Ip() ip: string): Promise<ChallengeDto> {
		return { challengeId: await this.codes.send(email, ip) }
	}

	/** Signs in, creating the account the first time. */
	@Public()
	@Post("session")
	@HttpCode(200)
	@ApiOkResponse({ type: ProfileDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	async signIn(
		@Body() { challengeId, code }: CodeDto,
		@Res({ passthrough: true }) response: Response,
	): Promise<ProfileDto> {
		const { user, token } = await this.codes.redeem(challengeId, code, null, async (tx, email) => {
			// Does nothing if the account exists, even if another device is creating it right now.
			await tx
				.insert(users)
				.values({ id: randomUUID(), email, createdAt: new Date() })
				.onDuplicateKeyUpdate({ set: { id: sql`${users.id}` } })
			const [user] = await tx.select().from(users).where(eq(users.email, email))
			return { user, token: await this.sessions.create(tx, user.id) }
		})
		this.sessions.setCookie(response, token)
		return toProfile(user)
	}

	@Delete("session")
	@HttpCode(204)
	@ApiNoContentResponse()
	async signOut(
		@CurrentSession() session: Session,
		@Res({ passthrough: true }) response: Response,
	): Promise<void> {
		await this.sessions.revoke(session)
		this.sessions.clearCookie(response)
	}
}
