import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"

import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { ErrorDto } from "../error.dto.js"
import { ChangeScoreDto, HoleScoreDto, ScoreboardDto } from "./scores.dto.js"
import { ScoresService } from "./scores.service.js"

@Controller("groups/:groupId/games/:gameId/rounds/:roundId/scores")
@ApiUnauthorizedResponse({ type: ErrorDto })
@ApiNotFoundResponse({ type: ErrorDto })
export class ScoresController {
	constructor(private readonly scores: ScoresService) {}

	@Get()
	@ApiOkResponse({ type: ScoreboardDto })
	read(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Param("roundId") roundId: string,
	): Promise<ScoreboardDto> {
		return this.scores.read(groupId, gameId, roundId, userId)
	}

	/** Changes one player's score on one hole. Sending the same change again does nothing more. */
	@Post()
	@HttpCode(200)
	@ApiOkResponse({ type: HoleScoreDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	change(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Param("roundId") roundId: string,
		@Body() change: ChangeScoreDto,
	): Promise<HoleScoreDto> {
		return this.scores.change(groupId, gameId, roundId, userId, change)
	}
}
