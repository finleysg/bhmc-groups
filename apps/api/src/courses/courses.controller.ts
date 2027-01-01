import { Body, Controller, Get, Param, Post, Put } from "@nestjs/common"
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiCreatedResponse,
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiOkResponse,
	ApiUnauthorizedResponse,
} from "@nestjs/swagger"

import { CurrentSession } from "../auth/guards.js"
import type { Session } from "../auth/sessions.service.js"
import { ErrorDto } from "../error.dto.js"
import { CourseDto, CourseSummaryDto, CreateCourseDto, UpdateCourseDto } from "./courses.dto.js"
import { CoursesService } from "./courses.service.js"

/** To copy a course, the website fills in a new one from it. */
@Controller("courses")
@ApiUnauthorizedResponse({ type: ErrorDto })
export class CoursesController {
	constructor(private readonly courses: CoursesService) {}

	@Get()
	@ApiOkResponse({ type: [CourseSummaryDto] })
	list(@CurrentSession() { userId }: Session): Promise<CourseSummaryDto[]> {
		return this.courses.list(userId)
	}

	@Post()
	@ApiCreatedResponse({ type: CourseDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	create(
		@CurrentSession() { userId }: Session,
		@Body() course: CreateCourseDto,
	): Promise<CourseDto> {
		return this.courses.create(userId, course)
	}

	@Get(":courseId")
	@ApiOkResponse({ type: CourseDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	read(
		@CurrentSession() { userId }: Session,
		@Param("courseId") courseId: string,
	): Promise<CourseDto> {
		return this.courses.read(courseId, userId)
	}

	@Put(":courseId")
	@ApiOkResponse({ type: CourseDto })
	@ApiBadRequestResponse({ type: ErrorDto })
	@ApiForbiddenResponse({ type: ErrorDto })
	@ApiNotFoundResponse({ type: ErrorDto })
	@ApiConflictResponse({ type: ErrorDto })
	update(
		@CurrentSession() { userId }: Session,
		@Param("courseId") courseId: string,
		@Body() course: UpdateCourseDto,
	): Promise<CourseDto> {
		return this.courses.update(courseId, userId, course)
	}
}
