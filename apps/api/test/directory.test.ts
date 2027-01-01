import { randomUUID } from "node:crypto"

import type { INestApplication } from "@nestjs/common"
import { eq } from "drizzle-orm"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

import { SessionsService } from "../src/auth/sessions.service.js"
import { DatabaseService } from "../src/database/database.service.js"
import { migrateDatabase } from "../src/database/migrate.js"
import {
	courses,
	directoryCourses,
	directoryUsage,
	groups,
	memberships,
	sessions,
	users,
} from "../src/database/schema.js"
import type { DirectoryCourseDto, DirectorySearchDto } from "../src/directory/directory.dto.js"
import { createDatabase, startApp } from "./support.js"

// Stands in for the outside directory. Nothing here reaches the real one.
const directory = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
let app: INestApplication<App>
let db: DatabaseService["db"]

beforeAll(async () => {
	vi.stubGlobal("fetch", directory)
	vi.stubEnv("GOLF_COURSE_API_KEY", "test-key")
	const url = await createDatabase("groups_directory_test")
	await migrateDatabase(url)
	app = await startApp(url)
	db = app.get(DatabaseService).db
})

afterAll(async () => {
	await app?.close()
})

beforeEach(async () => {
	directory.mockReset()
	const tables = [courses, directoryCourses, directoryUsage, memberships, groups, sessions, users]
	for (const table of tables) await db.delete(table)
})

interface Player {
	id: string
	cookie: string
}

async function newPlayer(): Promise<Player> {
	const id = randomUUID()
	await db
		.insert(users)
		.values({ id, email: `${id}@example.com`, name: "Pat", createdAt: new Date() })
	const token = await db.transaction((tx) => app.get(SessionsService).create(tx, id), {
		isolationLevel: "read committed",
	})
	return { id, cookie: `__Host-session=${token}` }
}

const call = (player: Player | undefined, path: string, query: object = {}) =>
	request(app.getHttpServer())
		.get(`/course-directory${path}`)
		.query(query)
		.set({ Host: "groups.test", Cookie: player?.cookie ?? "" })

const errorMessage = (response: request.Response) => (response.body as { message: string }).message

async function search(player: Player, query: string, more?: boolean): Promise<DirectorySearchDto> {
	return (await call(player, "", { query, more }).expect(200)).body as DirectorySearchDto
}

async function open(player: Player, updatedAt: string, id = ID): Promise<DirectoryCourseDto> {
	return (await call(player, `/${id}`, { updatedAt }).expect(200)).body as DirectoryCourseDto
}

const ID = "j7k2m9qb"
const OLD = "2026-01-01T00:00:00.000Z"
const NEW = "2026-06-01T00:00:00.000Z"

// Made up, in the same shape as the directory's real answers.
const HOLES = Array.from({ length: 18 }, (_, i) => ({ par: 4, yardage: 400, handicap: i + 1 }))
const tee = (name: string, yards: number, change: object = {}) => ({
	tee_name: name,
	course_rating: 70.1,
	slope_rating: 128,
	total_yards: yards,
	number_of_holes: 18,
	holes: HOLES,
	...change,
})
const course = (updated_at = OLD, change: object = {}) => ({
	id: ID,
	club_name: "Pine Lake Golf Club",
	course_name: "East/West",
	location: { city: "Springfield", state: "MN", country: "United States" },
	updated_at,
	tees: { male: [tee("White", 6300)], female: [] },
	...change,
})
const summaries = (...all: ReturnType<typeof course>[]) => ({
	courses: all.map((one) => ({ ...one, tees: { male: 1, female: 0 } })),
})

const answer = (body: unknown, status = 200) =>
	directory.mockImplementationOnce(() => Promise.resolve(Response.json(body, { status })))

const usage = async (who = "everyone") =>
	(await db.select().from(directoryUsage).where(eq(directoryUsage.who, who)))[0]?.requests

const today = () => new Date().toISOString().slice(0, 10)

describe("searching", () => {
	test("asks the directory only when no saved course matches, or for more", async () => {
		const pat = await newPlayer()
		const found = {
			id: ID,
			name: "Pine Lake Golf Club East/West",
			city: "Springfield",
			state: "MN",
			updatedAt: OLD,
		}
		answer(summaries(course()))
		expect(await search(pat, "pine lake")).toEqual({ courses: [found], hasMore: false })
		const [url, init] = directory.mock.lastCall!
		expect(url).toBe("https://api.golfcourseapi.com/v1/search?search_query=pine+lake")
		expect(init.headers).toEqual({ Authorization: "Bearer test-key" })
		// Finding it doesn't save it.
		expect(await db.select().from(directoryCourses)).toEqual([])

		answer({ course: course() })
		await open(pat, OLD)
		for (const query of ["  LAKE  pine ", "west", "springfield pine"]) {
			expect(await search(pat, query)).toEqual({ courses: [found], hasMore: true })
		}
		expect(directory).toHaveBeenCalledTimes(2)

		answer(summaries(course(), course(NEW, { id: "aaaaaaaa", course_name: "North" })))
		const more = await search(pat, "pine lake", true)
		expect(more.courses.map(({ name }) => name)).toEqual([
			"Pine Lake Golf Club East/West",
			"Pine Lake Golf Club North",
		])
		expect(more.hasMore).toBe(false)
		expect(directory).toHaveBeenCalledTimes(3)
	})

	test("treats % and _ as ordinary characters", async () => {
		const pat = await newPlayer()
		answer({ course: course() })
		await open(pat, OLD)
		answer({ courses: [] })
		expect((await search(pat, "%%%")).courses).toEqual([])
		answer({ courses: [] })
		expect((await search(pat, "p_ne")).courses).toEqual([])
	})

	test("needs a session and at least three letters", async () => {
		const pat = await newPlayer()
		await call(undefined, "", { query: "pine" }).expect(401)
		await call(undefined, `/${ID}`, { updatedAt: OLD }).expect(401)
		for (const query of ["", " pi ", "x".repeat(101)]) await call(pat, "", { query }).expect(400)
		await call(pat, "").expect(400)
		expect(directory).not.toHaveBeenCalled()
	})
})

describe("opening a course", () => {
	test("saves it, and asks again only when the directory has a newer one", async () => {
		const pat = await newPlayer()
		answer({ course: course(OLD) })
		const first = await open(pat, OLD)
		expect(first).toMatchObject({ id: ID, updatedAt: OLD, tees: [{ name: "White" }] })
		expect(await open(pat, OLD)).toEqual(first)
		expect(directory).toHaveBeenCalledOnce()

		answer({ course: course(NEW, { tees: { male: [tee("Gold", 5600)] } }) })
		expect(await open(pat, NEW)).toMatchObject({ updatedAt: NEW, tees: [{ name: "Gold" }] })
		expect(directory).toHaveBeenCalledTimes(2)
	})

	test("keeps a later correction to the saved course", async () => {
		const pat = await newPlayer()
		answer({ course: course(OLD) })
		await open(pat, OLD)
		await db
			.update(directoryCourses)
			.set({ city: "Corrected", updatedAt: new Date("2026-07-01T00:00:00Z") })
		expect((await open(pat, NEW)).city).toBe("Corrected")
		expect(directory).toHaveBeenCalledOnce()

		// Even if the search promised something newer than the directory then sends.
		answer({ course: course(NEW) })
		expect((await open(pat, "2026-08-01T00:00:00.000Z")).city).toBe("Corrected")
		expect(directory).toHaveBeenCalledTimes(2)
	})

	test("puts men's and women's ratings together, longest tee first, and leaves gaps empty", async () => {
		const pat = await newPlayer()
		const gaps = HOLES.map((hole, i) => (i === 0 ? { par: 9 } : hole))
		answer(
			// Also without the outer object, as the documentation has it.
			course(OLD, {
				tees: {
					male: [
						tee("Gold", 5600),
						tee("Blue", 6600, { course_rating: 72.3000001 }),
						tee("Front nine", 3300, { holes: HOLES.slice(9) }),
					],
					female: [tee("blue", 6600, { course_rating: null, slope_rating: 0, holes: gaps })],
				},
			}),
		)
		const { tees } = await open(pat, OLD)
		expect(tees.map(({ name, ratingSets }) => [name, ratingSets.map(({ name }) => name)])).toEqual([
			["Blue", ["Men", "Women"]],
			["Gold", ["Men"]],
		])
		const [men, women] = tees[0].ratingSets
		expect(men).toMatchObject({ courseRating: 72.3, slope: 128 })
		expect(women).toMatchObject({ courseRating: null, slope: null })
		expect(women.holes.slice(0, 2)).toEqual([
			{ par: null, strokeIndex: null },
			{ par: 4, strokeIndex: 2 },
		])
	})

	test("refuses anything that isn't a course ID without asking the directory", async () => {
		const pat = await newPlayer()
		for (const id of ["short", "..%2Fusage", "iiiiiiii"]) {
			await call(pat, `/${id}`, { updatedAt: OLD }).expect(404)
		}
		expect(directory).not.toHaveBeenCalled()
	})

	test("refuses times it can't read, which would ask for a saved course again", async () => {
		const pat = await newPlayer()
		answer({ course: course() })
		await open(pat, OLD)
		for (const updatedAt of ["yesterday", "2026-W01", "20261120", "2026-02-30T00:00:00.000Z"]) {
			await call(pat, `/${ID}`, { updatedAt }).expect(400)
		}
		expect(directory).toHaveBeenCalledOnce()
	})
})

describe("when the directory fails", () => {
	test.each<[string, () => unknown]>([
		["is down", () => directory.mockRejectedValueOnce(new TypeError("fetch failed"))],
		["has an error", () => answer({ error: "Oops" }, 500)],
		["refuses the key", () => answer({ error: "Invalid key" }, 401)],
		["sends something else", () => answer({ results: [] })],
		[
			"sends something that isn't JSON",
			() => directory.mockResolvedValueOnce(new Response("<html>")),
		],
	])("says so when it %s, after one try", async (_, fail) => {
		const pat = await newPlayer()
		fail()
		const response = await call(pat, "", { query: "pine" }).expect(503)
		expect(errorMessage(response)).toContain("enter the course yourself")
		expect(directory).toHaveBeenCalledOnce()
		fail()
		await call(pat, `/${ID}`, { updatedAt: OLD }).expect(503)
		expect(await db.select().from(directoryCourses)).toEqual([])
	})

	test("still opens an older saved course", async () => {
		const pat = await newPlayer()
		answer({ course: course(OLD) })
		const saved = await open(pat, OLD)
		answer({}, 500)
		expect(await open(pat, NEW)).toEqual(saved)
	})
})

describe("the daily limit", () => {
	test("isn't passed by simultaneous searches, and leaves room to open courses", async () => {
		const players = await Promise.all(Array.from({ length: 10 }, newPlayer))
		await db.insert(directoryUsage).values({ day: today(), who: "everyone", requests: 26 })
		directory.mockImplementation((url) =>
			Promise.resolve(
				Response.json(url.includes("search") ? { courses: [] } : { course: course() }),
			),
		)
		const responses = await Promise.all(
			players.map((player) => call(player, "", { query: "pine" })),
		)
		expect(responses.filter(({ status }) => status === 200)).toHaveLength(4)
		expect(responses.filter(({ status }) => status === 429)).toHaveLength(6)
		expect(directory).toHaveBeenCalledTimes(4)
		expect(await usage()).toBe(30)
		await open(players[0], OLD)

		await db.update(directoryUsage).set({ requests: 35 }).where(eq(directoryUsage.who, "everyone"))
		await call(players[0], `/${ID}`, { updatedAt: NEW }).expect(200)
		await call(players[0], "/aaaaaaaa", { updatedAt: NEW }).expect(429)
		expect(directory).toHaveBeenCalledTimes(5)
		// Saved courses can still be found.
		expect((await search(players[0], "pine")).courses).toHaveLength(1)
	})

	test("is shared out, so one player can't use it all", async () => {
		const pat = await newPlayer()
		const sam = await newPlayer()
		directory.mockImplementation(() => Promise.resolve(Response.json({ courses: [] })))
		for (let i = 0; i < 8; i++) await search(pat, "pine")
		const response = await call(pat, "", { query: "pine" }).expect(429)
		expect(errorMessage(response)).toContain("You've used")
		await search(sam, "pine")
		// The refused search wasn't counted.
		expect([await usage(), await usage(pat.id)]).toEqual([9, 8])
	})

	test("stops for the day when the directory says it was reached", async () => {
		const pat = await newPlayer()
		answer({ error: "daily usage limit exceeded" }, 429)
		await call(pat, "", { query: "pine" }).expect(429)
		await call(pat, "", { query: "pine" }).expect(429)
		await call(pat, `/${ID}`, { updatedAt: OLD }).expect(429)
		expect(directory).toHaveBeenCalledOnce()
	})

	test("starts over each day", async () => {
		const pat = await newPlayer()
		await db.insert(directoryUsage).values({ day: "2026-01-01", who: "everyone", requests: 35 })
		answer({ courses: [] })
		await search(pat, "pine")
	})
})

test("a group's course remembers where it came from, if that exists", async () => {
	const pat = await newPlayer()
	const groupId = randomUUID()
	const now = new Date()
	await db.insert(groups).values({ id: groupId, name: "Crew", creatorId: pat.id, createdAt: now })
	await db.insert(memberships).values({ groupId, userId: pat.id, joinedAt: now })
	answer({ course: course() })
	const { name, city, state, tees } = await open(pat, OLD)
	const create = (directoryId: string) =>
		request(app.getHttpServer())
			.post("/courses")
			.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: pat.cookie })
			.send({ groupId, name, city, state, tees, timeZone: "America/Chicago", directoryId })
	await create("aaaaaaaa").expect(400)
	await create(ID).expect(201)
	expect(await db.select().from(courses)).toMatchObject([{ directoryId: ID }])
})

test("without a key, only saved courses are found", async () => {
	vi.stubEnv("GOLF_COURSE_API_KEY", "")
	const keyless = await startApp(process.env.DATABASE_URL!)
	try {
		const pat = await newPlayer()
		const response = await request(keyless.getHttpServer())
			.get("/course-directory")
			.query({ query: "pine" })
			.set({ Host: "groups.test", Cookie: pat.cookie })
			.expect(200)
		expect(response.body).toEqual({ courses: [], hasMore: false })
		expect(directory).not.toHaveBeenCalled()
	} finally {
		await keyless.close()
	}
})
