import { HttpException, HttpStatus, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, eq, lt, sql } from "drizzle-orm"

import { DatabaseService } from "../database/database.service.js"
import { directoryCourses, directoryUsage } from "../database/schema.js"
import { DirectoryClient, limitReached } from "./directory.client.js"
import { DIRECTORY_ID, type DirectorySummary, readCourse, readSearch } from "./directory-data.js"
import type {
	DirectoryCourseDto,
	DirectorySearchDto,
	DirectorySummaryDto,
} from "./directory.dto.js"

// What the directory's free plan allows.
const DAILY_LIMIT = 35
// Searches stop sooner, so that courses already found can still be opened.
const SEARCH_LIMITS = { everyone: 30, player: 8 }
const OPEN_LIMITS = { everyone: DAILY_LIMIT, player: 10 }
const MAX_RESULTS = 20

/** Finds courses among the saved ones first, and asks the outside directory only when needed. */
@Injectable()
export class DirectoryService {
	constructor(
		private readonly database: DatabaseService,
		private readonly client: DirectoryClient,
	) {}

	async search(userId: string, query: string, more: boolean): Promise<DirectorySearchDto> {
		const saved = more ? [] : await this.findSaved(query)
		if (saved.length > 0 || !this.client.enabled) {
			return { courses: saved.map(toSummary), hasMore: !more && this.client.enabled }
		}
		const found = await this.request(userId, SEARCH_LIMITS, () =>
			this.client.search(query, readSearch),
		)
		return { courses: found.slice(0, MAX_RESULTS).map(toSummary), hasMore: false }
	}

	/** Gets a course, asking the directory only if the search found a newer one than is saved. */
	async open(userId: string, id: string, updatedAt: Date): Promise<DirectoryCourseDto> {
		if (!DIRECTORY_ID.test(id)) throw courseNotFound()
		const saved = await this.read(id)
		if (saved && (saved.updatedAt >= updatedAt || !this.client.enabled)) return toCourse(saved)
		if (!this.client.enabled) throw courseNotFound()

		try {
			const course = await this.request(userId, OPEN_LIMITS, () => this.client.get(id, readCourse))
			await this.database.db
				.insert(directoryCourses)
				.values({ ...course, id })
				.onDuplicateKeyUpdate({ set: { id } })
			// Someone may have saved a newer one in the meantime.
			await this.database.db
				.update(directoryCourses)
				.set({ ...course, id })
				.where(and(eq(directoryCourses.id, id), lt(directoryCourses.updatedAt, course.updatedAt)))
		} catch (error) {
			// An older course to check against the scorecard is better than none.
			if (!saved || !(error instanceof HttpException)) throw error
		}
		return toCourse((await this.read(id))!)
	}

	private async read(id: string) {
		const [course] = await this.database.db
			.select()
			.from(directoryCourses)
			.where(eq(directoryCourses.id, id))
		return course as typeof course | undefined
	}

	/** Courses with every word of the query somewhere in their name or city. */
	private findSaved(query: string): Promise<DirectorySummary[]> {
		const { id, clubName, courseName, city, state, updatedAt } = directoryCourses
		const words = query.split(" ").map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`)
		return this.database.db
			.select({ id, clubName, courseName, city, state, updatedAt })
			.from(directoryCourses)
			.where(
				and(
					...words.map(
						(word) => sql`concat_ws(' ', ${clubName}, ${courseName}, ${city}) like ${word}`,
					),
				),
			)
			.orderBy(asc(clubName), asc(courseName))
			.limit(MAX_RESULTS)
	}

	/** Counts a request against today's limits, then makes it. */
	private async request<T>(
		userId: string,
		limits: { everyone: number; player: number },
		work: () => Promise<T>,
	): Promise<T> {
		const day = new Date().toISOString().slice(0, 10)
		// Counted before it is made, so requests at the same time can't pass the limit together. The
		// shared row comes first and stays locked, and going over a limit undoes both.
		await this.database.db.transaction(
			async (tx) => {
				const count = async (who: string) => {
					await tx
						.insert(directoryUsage)
						.values({ day, who, requests: 1 })
						.onDuplicateKeyUpdate({ set: { requests: sql`${directoryUsage.requests} + 1` } })
					const [{ requests }] = await tx
						.select({ requests: directoryUsage.requests })
						.from(directoryUsage)
						.where(and(eq(directoryUsage.day, day), eq(directoryUsage.who, who)))
					return requests
				}
				if ((await count("everyone")) > limits.everyone) throw limitReached()
				if ((await count(userId)) > limits.player) throw playerLimitReached()
			},
			{ isolationLevel: "read committed" },
		)
		try {
			return await work()
		} catch (error) {
			if (error instanceof HttpException && error.getStatus() === 429) {
				// The directory counted more than we did, so don't ask again today.
				await this.database.db
					.update(directoryUsage)
					.set({ requests: DAILY_LIMIT })
					.where(and(eq(directoryUsage.day, day), eq(directoryUsage.who, "everyone")))
			}
			throw error
		}
	}
}

const courseNotFound = () => new NotFoundException("That course isn't in the directory.")

const playerLimitReached = () =>
	new HttpException(
		{
			message:
				"You've used the course directory a lot today. Try again tomorrow, or enter the course yourself.",
		},
		HttpStatus.TOO_MANY_REQUESTS,
	)

function toSummary(course: DirectorySummary): DirectorySummaryDto {
	const { id, clubName, courseName, city, state, updatedAt } = course
	const sameName = clubName.toLowerCase().includes(courseName.toLowerCase())
	const name = sameName ? clubName : `${clubName} ${courseName}`.trim()
	return { id, name, city, state, updatedAt: updatedAt.toISOString() }
}

const toCourse = (course: typeof directoryCourses.$inferSelect): DirectoryCourseDto => ({
	...toSummary(course),
	tees: course.tees,
})
