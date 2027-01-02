import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"

import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { ErrorDto } from "../error.dto.js"
import {
	AnswerDto,
	CancelGameDto,
	ChangeOrganizerDto,
	ChangePairingsDto,
	CreateGameDto,
	GameDto,
	GameSummaryDto,
	MakePairingsDto,
	MyGameDto,
	UpdateGameDto,
} from "./games.dto.js"
import { GamesService } from "./games.service.js"
import { PairingsService } from "./pairings.service.js"

@Controller("games")
@ApiUnauthorizedResponse({ type: ErrorDto })
export class MyGamesController {
	constructor(private readonly games: GamesService) {}

	/** Games to come that the player is in, in all of their groups. */
	@Get()
	@ApiOkResponse({ type: [MyGameDto] })
	list(@CurrentSession() { userId }: Session): Promise<MyGameDto[]> {
		return this.games.listMine(userId)
	}
}

@Controller("groups/:groupId/games")
@ApiUnauthorizedResponse({ type: ErrorDto })
@ApiNotFoundResponse({ type: ErrorDto })
export class GamesController {
	constructor(
		private readonly games: GamesService,
		private readonly pairings: PairingsService,
	) {}

	@Get()
	@ApiOkResponse({ type: [GameSummaryDto] })
	list(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
	): Promise<GameSummaryDto[]> {
		return this.games.list(groupId, userId)
	}

	@Post()
	@ApiCreatedResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	create(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Body() setup: CreateGameDto,
	): Promise<GameDto> {
		return this.games.create(groupId, userId, setup)
	}

	@Get(":gameId")
	@ApiOkResponse({ type: GameDto })
	read(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
	): Promise<GameDto> {
		return this.games.read(groupId, gameId, userId)
	}

	@Put(":gameId")
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	update(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Body() setup: UpdateGameDto,
	): Promise<GameDto> {
		return this.games.update(groupId, gameId, userId, setup)
	}

	/** Removes a game for good. It has to be cancelled first, so players can see what happened. */
	@Delete(":gameId")
	@HttpCode(204)
	@ApiNoContentResponse()
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	remove(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
	): Promise<void> {
		return this.games.remove(groupId, gameId, userId)
	}

	@Put(":gameId/cancelled")
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	cancel(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Body() { cancelled }: CancelGameDto,
	): Promise<GameDto> {
		return this.games.cancel(groupId, gameId, userId, cancelled)
	}

	@Put(":gameId/organizer")
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	changeOrganizer(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Body() { organizerId }: ChangeOrganizerDto,
	): Promise<GameDto> {
		return this.games.changeOrganizer(groupId, gameId, userId, organizerId)
	}

	/** A player's own answer, or one given for them by someone who can manage the game. */
	@Put(":gameId/rounds/:roundId/entries/:playerId")
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	answer(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Param("roundId") roundId: string,
		@Param("playerId") playerId: string,
		@Body() answer: AnswerDto,
	): Promise<GameDto> {
		return this.games.answer(groupId, gameId, roundId, userId, playerId, answer)
	}

	/** Replaces all of a round's pairings. */
	@Put(":gameId/rounds/:roundId/pairings")
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	changePairings(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Param("roundId") roundId: string,
		@Body() changes: ChangePairingsDto,
	): Promise<GameDto> {
		return this.pairings.change(groupId, gameId, roundId, userId, changes)
	}

	/** Replaces a round's pairings with new ones for everyone who is in. */
	@Post(":gameId/rounds/:roundId/pairings/generate")
	@HttpCode(200)
	@ApiOkResponse({ type: GameDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	makePairings(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("gameId") gameId: string,
		@Param("roundId") roundId: string,
		@Body() options: MakePairingsDto,
	): Promise<GameDto> {
		return this.pairings.make(groupId, gameId, roundId, userId, options)
	}
}
