import { Body, Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNoContentResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiTooManyRequestsResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"

import { EmailDto } from "../auth/auth.dto.js"
import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { ErrorDto } from "../error.dto.js"
import {
	CreateGroupDto,
	GroupDto,
	GroupSummaryDto,
	LeaveGroupDto,
	ReceivedInvitationDto,
} from "./groups.dto.js"
import { GroupsService } from "./groups.service.js"

/** To anyone who isn't a member, a group looks as if it doesn't exist. */
@Controller("groups")
@ApiUnauthorizedResponse({ type: ErrorDto })
export class GroupsController {
	constructor(private readonly groups: GroupsService) {}

	@Get()
	@ApiOkResponse({ type: [GroupSummaryDto] })
	list(@CurrentSession() { userId }: Session): Promise<GroupSummaryDto[]> {
		return this.groups.list(userId)
	}

	@Post()
	@ApiCreatedResponse({ type: GroupDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	create(
		@CurrentSession() { userId }: Session,
		@Body() { name }: CreateGroupDto,
	): Promise<GroupDto> {
		return this.groups.create(userId, name)
	}

	@Get(":groupId")
	@ApiOkResponse({ type: GroupDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	read(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
	): Promise<GroupDto> {
		return this.groups.read(groupId, userId)
	}

	@Post(":groupId/leave")
	@HttpCode(204)
	@ApiNoContentResponse()
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	leave(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Body() { successorId }: LeaveGroupDto,
	): Promise<void> {
		return this.groups.leave(groupId, userId, successorId)
	}

	@Delete(":groupId/members/:memberId")
	@ApiOkResponse({ type: GroupDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	removeMember(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("memberId") memberId: string,
	): Promise<GroupDto> {
		return this.groups.removeMember(groupId, userId, memberId)
	}

	@Post(":groupId/invitations")
	@ApiCreatedResponse({ type: GroupDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	@ApiTooManyRequestsResponse({ type: ErrorDto })
	invite(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Body() { email }: EmailDto,
	): Promise<GroupDto> {
		return this.groups.invite(groupId, userId, email)
	}

	@Delete(":groupId/invitations/:invitationId")
	@ApiOkResponse({ type: GroupDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	cancelInvitation(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
		@Param("invitationId") invitationId: string,
	): Promise<GroupDto> {
		return this.groups.cancelInvitation(groupId, userId, invitationId)
	}
}

/**
 * Invitations that the signed-in player has received. They need no secret link, because signing in
 * already proved that the invited address is theirs.
 */
@Controller("invitations")
@ApiUnauthorizedResponse({ type: ErrorDto })
export class InvitationsController {
	constructor(private readonly groups: GroupsService) {}

	@Get()
	@ApiOkResponse({ type: [ReceivedInvitationDto] })
	list(@CurrentSession() { userId }: Session): Promise<ReceivedInvitationDto[]> {
		return this.groups.received(userId)
	}

	@Post(":groupId/accept")
	@HttpCode(200)
	@ApiOkResponse({ type: GroupDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	accept(
		@CurrentSession() { userId }: Session,
		@Param("groupId") groupId: string,
	): Promise<GroupDto> {
		return this.groups.accept(groupId, userId)
	}

	@Post(":groupId/decline")
	@HttpCode(204)
	@ApiNoContentResponse()
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	decline(@CurrentSession() { userId }: Session, @Param("groupId") groupId: string): Promise<void> {
		return this.groups.decline(groupId, userId)
	}
}
