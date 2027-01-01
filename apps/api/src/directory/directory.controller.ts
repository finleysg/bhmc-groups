import { Controller, Get, Param, Query } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiServiceUnavailableResponse,
	ApiTooManyRequestsResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"

import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { ErrorDto } from "../error.dto.js"
import {
	DirectoryCourseDto,
	DirectorySearchDto,
	OpenDirectoryCourseDto,
	SearchDirectoryDto,
} from "./directory.dto.js"
import { DirectoryService } from "./directory.service.js"

/** Courses to start a group's own course from. */
@Controller("course-directory")
@ApiUnauthorizedResponse({ type: ErrorDto })
@ApiBadRequestResponse({ type: ErrorDto })
@ApiTooManyRequestsResponse({ type: ErrorDto })
@ApiServiceUnavailableResponse({ type: ErrorDto })
export class DirectoryController {
	constructor(private readonly directory: DirectoryService) {}

	@Get()
	@ApiOkResponse({ type: DirectorySearchDto })
	search(
		@CurrentSession() { userId }: Session,
		@Query() { query, more }: SearchDirectoryDto,
	): Promise<DirectorySearchDto> {
		return this.directory.search(userId, query, more === "true")
	}

	@Get(":directoryId")
	@ApiOkResponse({ type: DirectoryCourseDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	open(
		@CurrentSession() { userId }: Session,
		@Param("directoryId") directoryId: string,
		@Query() { updatedAt }: OpenDirectoryCourseDto,
	): Promise<DirectoryCourseDto> {
		return this.directory.open(userId, directoryId, new Date(updatedAt))
	}
}
