import { randomUUID } from "node:crypto"

import type { INestApplication } from "@nestjs/common"
import { and, eq } from "drizzle-orm"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"

import { SessionsService } from "../src/auth/sessions.service.js"
import type { CourseDto, CreateCourseDto, RatingSetDto } from "../src/courses/courses.dto.js"
import { DatabaseService } from "../src/database/database.service.js"
import { migrateDatabase } from "../src/database/migrate.js"
import {
	courses,
	groups,
	holes,
	memberships,
	ratingSets,
	sessions,
	tees,
	users,
} from "../src/database/schema.js"
import { createDatabase, startApp } from "./support.js"

let app: INestApplication<App>
let db: DatabaseService["db"]

beforeAll(async () => {
	const url = await createDatabase("groups_courses_test")
	await migrateDatabase(url)
	app = await startApp(url)
	db = app.get(DatabaseService).db
})

afterAll(async () => {
	await app?.close()
})

beforeEach(async () => {
	for (const table of [courses, memberships, groups, sessions, users]) await db.delete(table)
})

interface Player {
	id: string
	cookie: string
}

async function newPlayer(name: string): Promise<Player> {
	const id = randomUUID()
	const email = `${name.toLowerCase()}@example.com`
	await db.insert(users).values({ id, email, name, createdAt: new Date() })
	const token = await db.transaction((tx) => app.get(SessionsService).create(tx, id))
	return { id, cookie: `__Host-session=${token}` }
}

async function newGroup(name: string, ...[creator, ...others]: Player[]): Promise<string> {
	const id = randomUUID()
	const now = new Date()
	await db.insert(groups).values({ id, name, creatorId: creator.id, createdAt: now })
	await db
		.insert(memberships)
		.values(
			[creator, ...others].map((player) => ({ groupId: id, userId: player.id, joinedAt: now })),
		)
	return id
}

function call(
	player: Player | undefined,
	method: "get" | "post" | "put",
	path: string,
	body?: object,
) {
	return request(app.getHttpServer())
		[method](path)
		.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: player?.cookie ?? "" })
		.send(body)
}

const errorMessage = (response: request.Response) => (response.body as { message: string }).message

const PARS = [4, 5, 3, 4, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const STROKE_INDEXES = [7, 3, 17, 1, 11, 9, 15, 5, 13, 8, 2, 18, 4, 10, 12, 16, 6, 14]
const MEN = PARS.map((par, i) => ({ par, strokeIndex: STROKE_INDEXES[i] }))
// Women's cards can have other pars and hole handicaps.
const WOMEN = PARS.map((par, i) => ({
	par: i === 3 ? 5 : par,
	strokeIndex: 19 - STROKE_INDEXES[i],
}))

const set = (name: string, courseRating: number, slope: number, holes = MEN): RatingSetDto => ({
	name,
	courseRating,
	slope,
	holes,
})

const definition = (groupId: string, name = "Bunker Hills"): CreateCourseDto => ({
	groupId,
	name,
	timeZone: "America/Chicago",
	tees: [
		{ name: "White", ratingSets: [set("Men", 70, 128), set("Women", 75.4, 135, WOMEN)] },
		{ name: "Blue", ratingSets: [set("Men", 72.3, 133)] },
	],
})

async function create(player: Player, course: CreateCourseDto): Promise<CourseDto> {
	return (await call(player, "post", "/courses", course).expect(201)).body as CourseDto
}

async function read(player: Player, id: string): Promise<CourseDto> {
	return (await call(player, "get", `/courses/${id}`).expect(200)).body as CourseDto
}

describe("adding a course", () => {
	test("keeps every tee, rating set, and hole in order", async () => {
		const pat = await newPlayer("Pat")
		const groupId = await newGroup("Tuesday Crew", pat)
		const course = definition(groupId)
		const created = await create(pat, course)
		expect(created).toEqual({
			id: expect.any(String) as string,
			name: "Bunker Hills",
			timeZone: "America/Chicago",
			groupName: "Tuesday Crew",
			abandoned: false,
			version: 1,
			tees: course.tees,
		})
		expect(await read(pat, created.id)).toEqual(created)
	})

	test("refuses a group the player isn't in, whether or not it exists", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const groupId = await newGroup("Tuesday Crew", pat)
		const response = await call(sam, "post", "/courses", definition(groupId)).expect(404)
		const missing = await call(sam, "post", "/courses", definition(randomUUID())).expect(404)
		expect(missing.body).toEqual(response.body)
		expect(await db.select().from(courses)).toEqual([])
	})

	test("lets only one of two simultaneous courses have a name, ignoring case", async () => {
		const pat = await newPlayer("Pat")
		const groupId = await newGroup("Tuesday Crew", pat)
		const responses = await Promise.all(
			["Bunker Hills", " bunker  HILLS"].map((name) =>
				call(pat, "post", "/courses", definition(groupId, name)),
			),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([201, 409])
		const refused = responses.find(({ status }) => status === 409)!
		expect(errorMessage(refused)).toContain("already has that name")
		expect(await db.select().from(tees)).toHaveLength(2)
	})
})

describe("checking a course", () => {
	const withSet = (change: object) => (course: CreateCourseDto) => ({
		...course,
		tees: [{ name: "White", ratingSets: [{ ...set("Men", 70, 128), ...change }] }],
	})
	const withHole = (change: object) =>
		withSet({ holes: [{ ...MEN[0], ...change }, ...MEN.slice(1)] })

	test.each<[string, (course: CreateCourseDto) => object, string]>([
		["no name", (course) => ({ ...course, name: " " }), "name for the course"],
		["another time zone", (course) => ({ ...course, timeZone: "Europe/Paris" }), "time zone"],
		["no tees", (course) => ({ ...course, tees: [] }), "at least one tee"],
		["tees that aren't a list", (course) => ({ ...course, tees: "White" }), ""],
		["a tee that is null", (course) => ({ ...course, tees: [null] }), ""],
		[
			"two tees with one name",
			(course) => ({ ...course, tees: [course.tees[0], { ...course.tees[1], name: "white " }] }),
			"same name",
		],
		[
			"a tee with no rating",
			(course) => ({ ...course, tees: [{ name: "White", ratingSets: [] }] }),
			"needs a rating",
		],
		[
			"two ratings with one name",
			(course) => ({
				...course,
				tees: [{ name: "White", ratingSets: [set("Men", 70, 128), set("men", 71, 128)] }],
			}),
			"same name",
		],
		["a rating with two decimals", withSet({ courseRating: 70.25 }), "course rating"],
		["a rating that is too low", withSet({ courseRating: 36 }), "course rating"],
		["a slope that is too high", withSet({ slope: 156 }), "slope"],
		["17 holes", withSet({ holes: MEN.slice(1) }), "18 holes"],
		["19 holes", withSet({ holes: [...MEN, MEN[0]] }), ""],
		["a hole that is null", withSet({ holes: [null, ...MEN.slice(1)] }), ""],
		["a par of 2", withHole({ par: 2 }), "par"],
		["a hole handicap of 19", withHole({ strokeIndex: 19 }), "handicap"],
		["a hole handicap used twice", withHole({ strokeIndex: 3 }), "once"],
	])("refuses %s", async (_, change, message) => {
		const pat = await newPlayer("Pat")
		const groupId = await newGroup("Tuesday Crew", pat)
		const body = change(definition(groupId))
		const response = await call(pat, "post", "/courses", body).expect(400)
		expect(errorMessage(response)).toContain(message)
	})
})

describe("who can see and change a course", () => {
	test("lets everyone read it, without naming the group to outsiders", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const course = await create(pat, definition(await newGroup("Tuesday Crew", pat)))
		await create(sam, definition(await newGroup("Sunday Crew", sam), "Alpine"))

		expect(await read(sam, course.id)).toEqual({ ...course, groupName: null })
		const list = await call(sam, "get", "/courses").expect(200)
		expect(list.body).toEqual([
			{ id: expect.any(String) as string, name: "Alpine", groupName: "Sunday Crew" },
			{ id: course.id, name: "Bunker Hills", groupName: null },
		])
		await call(undefined, "get", "/courses").expect(401)
		await call(undefined, "get", `/courses/${course.id}`).expect(401)
		await call(sam, "get", `/courses/${randomUUID()}`).expect(404)
	})

	test("lets another group copy it but not change it", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const original = await create(pat, definition(await newGroup("Tuesday Crew", pat)))
		const groupId = await newGroup("Sunday Crew", sam)

		const change = { ...original, name: "Taken over" }
		const response = await call(sam, "put", `/courses/${original.id}`, change).expect(403)
		expect(errorMessage(response)).toContain("You can copy it")

		const seen = await read(sam, original.id)
		await call(sam, "post", "/courses", { ...seen, groupId }).expect(409)
		const copy = await create(sam, { ...seen, groupId, name: "Bunker Hills East" })
		expect(copy.tees).toEqual(original.tees)
		const changed = { ...copy, tees: [copy.tees[1]] }
		await call(sam, "put", `/courses/${copy.id}`, changed).expect(200)
		expect(await read(pat, original.id)).toEqual(original)
	})

	test("lets any current member change it, until they leave", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const groupId = await newGroup("Tuesday Crew", pat, sam)
		const course = await create(pat, definition(groupId))

		const change = {
			...course,
			name: "Bunker Hills East",
			timeZone: "America/Denver",
			tees: [{ name: "Gold", ratingSets: [set("Women", 69.1, 120, WOMEN)] }, course.tees[0]],
		}
		const response = await call(sam, "put", `/courses/${course.id}`, change).expect(200)
		expect(response.body).toEqual({ ...change, version: 2 })
		// Nothing is left of what was replaced.
		expect(await db.select().from(tees)).toHaveLength(2)
		expect(await db.select().from(ratingSets)).toHaveLength(3)
		expect(await db.select().from(holes)).toHaveLength(54)

		await db
			.update(memberships)
			.set({ endedAt: new Date() })
			.where(and(eq(memberships.groupId, groupId), eq(memberships.userId, sam.id)))
		await call(sam, "put", `/courses/${course.id}`, { ...change, version: 2 }).expect(403)
		expect((await read(sam, course.id)).groupName).toBeNull()
	})
})

describe("a course whose group has closed", () => {
	async function abandon(player: Player): Promise<CourseDto> {
		const groupId = await newGroup("Tuesday Crew", player)
		const course = await create(player, definition(groupId))
		await call(player, "post", `/groups/${groupId}/leave`, { successorId: null }).expect(204)
		return course
	}

	test("stays readable until one of two simultaneous copies replaces it", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const course = await abandon(pat)
		expect(await read(sam, course.id)).toEqual({ ...course, groupName: null, abandoned: true })
		await call(pat, "put", `/courses/${course.id}`, course).expect(403)

		const groupIds = [await newGroup("Crew 1", pat), await newGroup("Crew 2", sam)]
		const responses = await Promise.all(
			[pat, sam].map((player, i) =>
				call(player, "post", "/courses", { ...course, groupId: groupIds[i], name: "bunker hills" }),
			),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([201, 409])
		const rows = await db.select().from(courses)
		expect(rows.map(({ name }) => name)).toEqual(["bunker hills"])
		await call(sam, "get", `/courses/${course.id}`).expect(404)
	})

	test("gives its name to a course that is renamed", async () => {
		const pat = await newPlayer("Pat")
		const { name } = await abandon(pat)
		const other = await create(pat, definition(await newGroup("Sunday Crew", pat), "Alpine"))
		await call(pat, "put", `/courses/${other.id}`, { ...other, name }).expect(200)
		expect(await db.select().from(courses)).toHaveLength(1)
	})
})

describe("changing a course", () => {
	test("keeps one of two simultaneous changes and refuses the other", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const course = await create(pat, definition(await newGroup("Tuesday Crew", pat, sam)))
		const responses = await Promise.all(
			[pat, sam].map((player, i) =>
				call(player, "put", `/courses/${course.id}`, { ...course, name: `Course ${i}` }),
			),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([200, 409])
		const kept = responses.find(({ status }) => status === 200)!
		expect(await read(pat, course.id)).toEqual(kept.body)
	})

	test("refuses another course's name and changes nothing", async () => {
		const pat = await newPlayer("Pat")
		const groupId = await newGroup("Tuesday Crew", pat)
		const course = await create(pat, definition(groupId))
		await create(pat, definition(groupId, "Alpine"))
		const change = { ...course, name: "ALPINE", tees: [course.tees[0]] }
		await call(pat, "put", `/courses/${course.id}`, change).expect(409)
		expect(await read(pat, course.id)).toEqual(course)
	})

	test("says so when the course doesn't exist", async () => {
		const pat = await newPlayer("Pat")
		const change = { ...definition(await newGroup("Tuesday Crew", pat)), version: 1 }
		await call(pat, "put", `/courses/${randomUUID()}`, change).expect(404)
	})
})
