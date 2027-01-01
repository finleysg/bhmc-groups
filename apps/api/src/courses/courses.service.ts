import { randomUUID } from "node:crypto"

import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm"

import { DatabaseService, isDuplicate, type Transaction } from "../database/database.service.js"
import { courses, groups, holes, memberships, ratingSets, tees } from "../database/schema.js"
import { groupNotFound, isMember } from "../groups/groups.service.js"
import type {
	CourseDto,
	CourseSummaryDto,
	CreateCourseDto,
	TeeDto,
	TimeZone,
	UpdateCourseDto,
} from "./courses.dto.js"

@Injectable()
export class CoursesService {
	constructor(private readonly database: DatabaseService) {}

	list(userId: string): Promise<CourseSummaryDto[]> {
		return this.database.db
			.select({ id: courses.id, name: courses.name, groupName: groups.name })
			.from(courses)
			.leftJoin(memberships, isOwner(userId))
			.leftJoin(groups, eq(groups.id, memberships.groupId))
			.orderBy(asc(courses.name))
	}

	async read(courseId: string, userId: string): Promise<CourseDto> {
		// One query, so a change saved at the same time can't mix two versions.
		const rows = await this.database.db
			.select({ course: courses, groupName: groups.name, tee: tees, set: ratingSets, hole: holes })
			.from(courses)
			.leftJoin(memberships, isOwner(userId))
			.leftJoin(groups, eq(groups.id, memberships.groupId))
			.innerJoin(tees, eq(tees.courseId, courses.id))
			.innerJoin(ratingSets, eq(ratingSets.teeId, tees.id))
			.innerJoin(holes, eq(holes.ratingSetId, ratingSets.id))
			.where(eq(courses.id, courseId))
			.orderBy(asc(tees.position), asc(ratingSets.position), asc(holes.number))
		if (rows.length === 0) throw courseNotFound()

		const courseTees: TeeDto[] = []
		for (const { tee, set, hole } of rows) {
			if (hole.number === 1) {
				if (set.position === 0) courseTees.push({ name: tee.name, ratingSets: [] })
				const { name, courseRating, slope } = set
				courseTees.at(-1)!.ratingSets.push({ name, courseRating, slope, holes: [] })
			}
			const { par, strokeIndex } = hole
			courseTees.at(-1)!.ratingSets.at(-1)!.holes.push({ par, strokeIndex })
		}
		const [{ course, groupName }] = rows
		const [group] = await this.database.db
			.select({ archivedAt: groups.archivedAt })
			.from(groups)
			.where(eq(groups.id, course.groupId))
		return {
			id: course.id,
			name: course.name,
			timeZone: course.timeZone as TimeZone,
			groupName,
			abandoned: group.archivedAt !== null,
			version: course.version,
			tees: courseTees,
		}
	}

	async create(userId: string, course: CreateCourseDto): Promise<CourseDto> {
		const id = randomUUID()
		const { groupId, name, timeZone } = course
		await this.change(async (tx) => {
			if (!(await isMember(tx, groupId, userId))) throw groupNotFound()
			await removeAbandoned(tx, name)
			await tx.insert(courses).values({ id, groupId, name, timeZone, createdAt: new Date() })
			await insertTees(tx, id, course.tees)
		})
		return this.read(id, userId)
	}

	async update(courseId: string, userId: string, course: UpdateCourseDto): Promise<CourseDto> {
		const { name, timeZone, version } = course
		await this.change(async (tx) => {
			const [current] = await tx
				.select()
				.from(courses)
				.where(eq(courses.id, courseId))
				.for("update")
			if (!current) throw courseNotFound()
			if (!(await isMember(tx, current.groupId, userId))) {
				throw new ForbiddenException(
					"Only members of the group that added this course can change it. You can copy it instead.",
				)
			}
			if (current.version !== version) {
				throw new ConflictException(
					"Someone else changed this course while you were editing it. Open it again to see their changes.",
				)
			}
			await removeAbandoned(tx, name)
			await tx
				.update(courses)
				.set({ name, timeZone, version: version + 1 })
				.where(eq(courses.id, courseId))
			await tx.delete(tees).where(eq(tees.courseId, courseId))
			await insertTees(tx, courseId, course.tees)
		})
		return this.read(courseId, userId)
	}

	/** Runs a change in a transaction. See GroupsService for the isolation level. */
	private async change(work: (tx: Transaction) => Promise<void>): Promise<void> {
		try {
			await this.database.db.transaction(work, { isolationLevel: "read committed" })
		} catch (error) {
			// Names are the only values from the request that the database can find a duplicate of.
			if (!isDuplicate(error)) throw error
			throw new ConflictException("Another course already has that name. Choose a different one.")
		}
	}
}

const courseNotFound = () => new NotFoundException("That course doesn't exist.")

/** Joins the player's membership of the group that added the course. */
const isOwner = (userId: string) =>
	and(
		eq(memberships.groupId, courses.groupId),
		eq(memberships.userId, userId),
		isNull(memberships.endedAt),
	)

/**
 * Makes way for a course with this name if the one that has it belongs to a closed group. Otherwise
 * nobody could ever correct that course or use its name. Closed groups never open again.
 */
async function removeAbandoned(tx: Transaction, name: string): Promise<void> {
	const [abandoned] = await tx
		.select({ id: courses.id })
		.from(courses)
		.innerJoin(groups, eq(groups.id, courses.groupId))
		.where(and(eq(courses.name, name), isNotNull(groups.archivedAt)))
	if (abandoned) await tx.delete(courses).where(eq(courses.id, abandoned.id))
}

async function insertTees(tx: Transaction, courseId: string, courseTees: TeeDto[]): Promise<void> {
	const teeRows = courseTees.map(({ name, ratingSets }, position) => ({
		id: randomUUID(),
		courseId,
		position,
		name,
		ratingSets,
	}))
	const setRows = teeRows.flatMap((tee) =>
		tee.ratingSets.map((set, position) => ({ ...set, id: randomUUID(), teeId: tee.id, position })),
	)
	const holeRows = setRows.flatMap((set) =>
		set.holes.map((hole, i) => ({ ...hole, ratingSetId: set.id, number: i + 1 })),
	)
	await tx.insert(tees).values(teeRows)
	await tx.insert(ratingSets).values(setRows)
	await tx.insert(holes).values(holeRows)
}
