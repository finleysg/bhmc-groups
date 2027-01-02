import { randomUUID } from "node:crypto"

import type { INestApplication } from "@nestjs/common"
import { eq } from "drizzle-orm"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"

import { SessionsService } from "../src/auth/sessions.service.js"
import type { CourseDto, TeeDto } from "../src/courses/courses.dto.js"
import { DatabaseService } from "../src/database/database.service.js"
import { migrateDatabase } from "../src/database/migrate.js"
import {
	courses,
	games,
	groups,
	memberships,
	pairings,
	roundEntries,
	rounds,
	scoreChanges,
	sessions,
	users,
} from "../src/database/schema.js"
import type {
	AnswerDto,
	CreateGameDto,
	GameDto,
	GameSummaryDto,
	PairingChangeDto,
} from "../src/games/games.dto.js"
import type { ChangeScoreDto, HoleScoreDto, ScoreboardDto } from "../src/games/scores.dto.js"
import { createDatabase, startApp } from "./support.js"

const HOUR = 60 * 60_000

let app: INestApplication<App>
let db: DatabaseService["db"]

beforeAll(async () => {
	const url = await createDatabase("groups_games_test")
	await migrateDatabase(url)
	app = await startApp(url)
	db = app.get(DatabaseService).db
})

afterAll(async () => {
	await app?.close()
})

beforeEach(async () => {
	const tables = [
		roundEntries,
		pairings,
		rounds,
		games,
		courses,
		memberships,
		groups,
		sessions,
		users,
	]
	for (const table of tables) await db.delete(table)
})

interface Player {
	id: string
	name: string
	cookie: string
}

async function newPlayer(name: string): Promise<Player> {
	const id = randomUUID()
	await db.insert(users).values({
		id,
		email: `${name.toLowerCase()}@example.com`,
		phone: "6125550100",
		name,
		createdAt: new Date(),
	})
	const token = await db.transaction((tx) => app.get(SessionsService).create(tx, id), {
		isolationLevel: "read committed",
	})
	return { id, name, cookie: `__Host-session=${token}` }
}

function call(
	player: Player,
	method: "get" | "post" | "put" | "delete",
	path: string,
	body?: object,
) {
	return request(app.getHttpServer())
		[method](path)
		.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: player.cookie })
		.send(body)
}

const errorMessage = (response: request.Response) => (response.body as { message: string }).message

const HOLES = Array.from({ length: 18 }, (_, i) => ({ par: 4, strokeIndex: i + 1 }))
const tee = (name: string, ...ratings: string[]): TeeDto => ({
	name,
	ratingSets: ratings.map((rating) => ({
		name: rating,
		courseRating: 71.3,
		slope: 130,
		holes: HOLES,
	})),
})
const WHITE = { tee: "White", rating: "Men" }
const BLUE = { tee: "Blue", rating: "Men" }

interface Crew {
	groupId: string
	course: CourseDto
	players: Player[]
}

/** A group with a course. The first player is its creator. */
async function newCrew(...names: string[]): Promise<Crew> {
	const players = []
	for (const name of names) players.push(await newPlayer(name))
	const groupId = randomUUID()
	const now = new Date()
	await db
		.insert(groups)
		.values({ id: groupId, name: `Crew of ${names[0]}`, creatorId: players[0].id, createdAt: now })
	await db
		.insert(memberships)
		.values(players.map(({ id }) => ({ groupId, userId: id, joinedAt: now })))
	const response = await call(players[0], "post", "/courses", {
		groupId,
		name: "Bunker Hills",
		city: "Coon Rapids",
		state: "MN",
		timeZone: "America/Chicago",
		tees: [tee("White", "Men", "Women"), tee("Blue", "Men")],
	}).expect(201)
	return { groupId, course: response.body as CourseDto, players }
}

// Far enough ahead to stay in the future. June 12, 2100 is a Saturday.
const setup = ({ course }: Crew, change: Partial<CreateGameDto> = {}): CreateGameDto => ({
	courseId: course.id,
	startsAt: "2100-06-12T08:00",
	playerLimit: null,
	signupDeadline: null,
	referenceTee: WHITE,
	teamSize: 1,
	...change,
})

async function create(crew: Crew, change?: Partial<CreateGameDto>, by = crew.players[0]) {
	const path = `/groups/${crew.groupId}/games`
	return (await call(by, "post", path, setup(crew, change)).expect(201)).body as GameDto
}

const pathOf = (crew: Crew, game: GameDto) => `/groups/${crew.groupId}/games/${game.id}`

async function read(crew: Crew, game: GameDto, by = crew.players[0]): Promise<GameDto> {
	return (await call(by, "get", pathOf(crew, game)).expect(200)).body as GameDto
}

const update = (crew: Crew, game: GameDto, change: object, by = crew.players[0]) =>
	call(by, "put", pathOf(crew, game), {
		...setup(crew),
		refreshCourse: false,
		version: game.version,
		...change,
	})

const IN: AnswerDto = { status: "in", tee: WHITE, handicapIndex: 12.3, notes: "" }
const OUT: AnswerDto = { status: "out", tee: null, handicapIndex: null, notes: "" }

const answer = (crew: Crew, game: GameDto, by: Player, body: object, player = by) =>
	call(by, "put", `${pathOf(crew, game)}/rounds/${game.rounds[0].id}/entries/${player.id}`, body)

/** Each player's status in order, such as "Pat in". */
const statuses = ({ rounds: [{ entries }] }: GameDto) =>
	entries.map(({ name, status }) => `${name} ${status}`)

/** Moves the round's times, in hours from now. */
const reschedule = (game: GameDto, startsIn: number, deadlineIn: number | null = null) =>
	db
		.update(rounds)
		.set({
			startsAt: new Date(Date.now() + startsIn * HOUR),
			signupDeadline: deadlineIn === null ? null : new Date(Date.now() + deadlineIn * HOUR),
		})
		.where(eq(rounds.id, game.rounds[0].id))

describe("creating a game", () => {
	test("names it, reads times where the course is, and makes the player its organizer", async () => {
		const crew = await newCrew("Pat", "Sam")
		const [, sam] = crew.players
		const game = await create(crew, { playerLimit: 8, signupDeadline: "2100-06-11T18:00" }, sam)
		expect(game).toEqual({
			id: expect.any(String) as string,
			name: "Bunker Hills, Sat Jun 12",
			organizerId: sam.id,
			canManage: true,
			cancelled: false,
			version: 1,
			rounds: [
				{
					id: expect.any(String) as string,
					courseId: crew.course.id,
					courseName: "Bunker Hills",
					timeZone: "America/Chicago",
					tees: [WHITE, { tee: "White", rating: "Women" }, BLUE],
					referenceTee: WHITE,
					// Daylight time there is five hours behind.
					startsAt: "2100-06-12T13:00:00.000Z",
					playerLimit: 8,
					signupDeadline: "2100-06-11T23:00:00.000Z",
					signupOpen: true,
					entries: [],
					teamSize: 1,
					pairings: [],
					pairingsVersion: 1,
				},
			],
		})
		expect(await read(crew, game)).toEqual({ ...game, canManage: false })
	})

	test("adds a number to a name the group already has, even at the same moment", async () => {
		const crew = await newCrew("Pat")
		const all = await Promise.all([1, 2, 3].map(() => create(crew)))
		expect(all.map(({ name }) => name).sort()).toEqual([
			"Bunker Hills, Sat Jun 12",
			"Bunker Hills, Sat Jun 12 (2)",
			"Bunker Hills, Sat Jun 12 (3)",
		])
		const other = await newCrew("Sam")
		expect((await create(other)).name).toBe("Bunker Hills, Sat Jun 12")
	})

	test("can use a course that another group added", async () => {
		const crew = await newCrew("Pat")
		const { course } = await newCrew("Sam")
		expect((await create({ ...crew, course })).rounds[0].courseId).toBe(course.id)
	})

	test.each<[string, object, number, string]>([
		["a course that doesn't exist", { courseId: randomUUID() }, 404, "course"],
		["a date that doesn't exist", { startsAt: "2100-02-30T08:00" }, 400, "first tee time"],
		["a time zone in the time", { startsAt: "2100-06-12T08:00Z" }, 400, "first tee time"],
		["a time in the past", { startsAt: "2026-06-12T08:00" }, 400, "still to come"],
		["a limit of one", { playerLimit: 1 }, 400, "player limit"],
		["a deadline after the start", { signupDeadline: "2100-06-12T08:01" }, 400, "deadline"],
		["a tee the course doesn't have", { referenceTee: { tee: "Red", rating: "Men" } }, 400, "tee"],
		["no reference tee", { referenceTee: null }, 400, "reference tee"],
		["teams of three", { teamSize: 3 }, 400, "teams of two"],
	])("refuses %s", async (_, change, status, message) => {
		const crew = await newCrew("Pat")
		const body = { ...setup(crew), ...change }
		const response = await call(crew.players[0], "post", `/groups/${crew.groupId}/games`, body)
		expect([response.status, errorMessage(response)]).toEqual([
			status,
			expect.stringContaining(message),
		])
	})
})

describe("answering", () => {
	test("keeps the tee, index, and notes, without changing the profile", async () => {
		const crew = await newCrew("Pat", "Sam")
		const [pat, sam] = crew.players
		const game = await create(crew)
		await answer(crew, game, sam, {
			...IN,
			tee: BLUE,
			handicapIndex: -1.5,
			notes: " Ride  with Pat ",
		})
		await answer(crew, game, pat, { ...OUT, notes: "Away" }).expect(200)
		const {
			rounds: [round],
		} = await read(crew, game)
		expect(round.entries).toEqual([
			{
				playerId: sam.id,
				name: "Sam",
				status: "in",
				handicapIndex: -1.5,
				tee: BLUE,
				notes: "Ride with Pat",
			},
			{
				playerId: pat.id,
				name: "Pat",
				status: "out",
				handicapIndex: null,
				tee: null,
				notes: "Away",
			},
		])
		const [{ handicapIndex }] = await db.select().from(users).where(eq(users.id, sam.id))
		expect(handicapIndex).toBeNull()
	})

	test("needs a tee that the course has", async () => {
		const crew = await newCrew("Pat")
		const game = await create(crew)
		for (const choice of [null, { tee: "Red", rating: "Men" }, { tee: "Blue", rating: "Women" }]) {
			await answer(crew, game, crew.players[0], { ...IN, tee: choice }).expect(400)
		}
		await answer(crew, game, crew.players[0], { ...IN, tee: undefined }).expect(400)
		await answer(crew, game, crew.players[0], { ...IN, notes: "x".repeat(201) }).expect(400)
	})

	test("gives the last place to one of two simultaneous players, and the other waits", async () => {
		for (let round = 0; round < 5; round++) {
			const crew = await newCrew(...["Pat", "Sam", "Alex"].map((name) => `${name}${round}`))
			const [pat, sam, alex] = crew.players
			const game = await create(crew, { playerLimit: 2 })
			await answer(crew, game, pat, IN).expect(200)
			const answers = await Promise.all([sam, alex].map((player) => answer(crew, game, player, IN)))
			expect(answers.map(({ status }) => status)).toEqual([200, 200])
			const { entries } = (await read(crew, game)).rounds[0]
			expect(entries.map(({ status }) => status)).toEqual(["in", "in", "waitlisted"])
		}
	})

	test("moves the waitlist up in signup order, and sends anyone who returns to the back", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex", "Jo", "Lee")
		const [pat, sam, alex, jo, lee] = crew.players
		const game = await create(crew, { playerLimit: 2 })
		for (const player of crew.players) await answer(crew, game, player, IN).expect(200)
		// Changing details doesn't change a player's turn.
		await answer(crew, game, alex, { ...IN, tee: BLUE }).expect(200)
		await answer(crew, game, pat, OUT).expect(200)
		await answer(crew, game, pat, IN).expect(200)
		expect(statuses(await read(crew, game))).toEqual([
			"Sam in",
			"Alex in",
			"Jo waitlisted",
			"Lee waitlisted",
			"Pat waitlisted",
		])
		// Someone who leaves the waitlist loses only their own turn.
		await answer(crew, game, jo, OUT).expect(200)
		await answer(crew, game, sam, OUT).expect(200)
		expect(statuses(await read(crew, game))).toEqual([
			"Alex in",
			"Lee in",
			"Pat waitlisted",
			"Sam out",
			"Jo out",
		])
		await update(crew, game, { playerLimit: 3 }, lee).expect(200)
		expect(statuses(await read(crew, game)).slice(0, 3)).toEqual(["Alex in", "Lee in", "Pat in"])
	})
})

describe("after the signup deadline", () => {
	test("players can't join, and those who are in decide who takes a free place", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex", "Jo", "Lee")
		const [pat, sam, alex, jo, lee] = crew.players
		const game = await create(crew, { playerLimit: 2 })
		for (const player of [sam, alex, jo]) await answer(crew, game, player, IN).expect(200)
		await reschedule(game, 24, -1)
		expect((await read(crew, game)).rounds[0].signupOpen).toBe(false)

		const refused = await answer(crew, game, lee, IN).expect(409)
		expect(errorMessage(refused)).toContain("Signup has closed")
		const full = await answer(crew, game, sam, IN, lee).expect(409)
		expect(errorMessage(full)).toContain("full")

		// Nobody moves up by themselves.
		await answer(crew, game, sam, OUT).expect(200)
		expect(statuses(await read(crew, game))).toEqual(["Alex in", "Jo waitlisted", "Sam out"])
		await answer(crew, game, jo, IN).expect(200)
		expect(statuses(await read(crew, game))).toContain("Jo waitlisted")
		// The place goes to whoever they choose, not to the next in line.
		await answer(crew, game, alex, IN, lee).expect(200)
		expect(statuses(await read(crew, game))).toEqual([
			"Alex in",
			"Lee in",
			"Jo waitlisted",
			"Sam out",
		])
		await answer(crew, game, pat, OUT, lee).expect(200)
		await answer(crew, game, pat, IN, jo).expect(200)
		expect(statuses(await read(crew, game)).slice(0, 2)).toEqual(["Alex in", "Jo in"])
	})

	test("without a deadline, signup closes at the first tee time", async () => {
		const crew = await newCrew("Pat", "Sam")
		const [pat, sam] = crew.players
		const game = await create(crew)
		await answer(crew, game, sam, { ...IN, notes: "Early" }).expect(200)
		await reschedule(game, -1)
		await answer(crew, game, pat, OUT).expect(200)
		// Tees and indexes can still be corrected, but not notes.
		await answer(crew, game, sam, { ...IN, tee: BLUE, notes: "Late" }).expect(200)
		const [entry] = (await read(crew, game)).rounds[0].entries
		expect(entry).toMatchObject({ tee: BLUE, notes: "Early" })
	})
})

describe("who can manage a game", () => {
	test("is the organizer and players who are in, for the setup and for others", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex", "Jo")
		const [pat, sam, alex, jo] = crew.players
		const game = await create(crew, { playerLimit: 2 }, pat)
		for (const player of [sam, alex, jo]) await answer(crew, game, player, IN).expect(200)

		// Jo is only waiting, and the group's creator has no special rights once not the organizer.
		for (const attempt of [
			update(crew, game, { playerLimit: 5 }, jo),
			answer(crew, game, jo, OUT, sam),
		]) {
			expect(errorMessage(await attempt.expect(403))).toContain("Only the organizer")
		}
		// A player's notes are their own.
		const change = { ...IN, handicapIndex: 9, notes: "Not yours" }
		await answer(crew, game, sam, { ...IN, notes: "Mine" }).expect(200)
		await answer(crew, game, alex, change, sam).expect(200)
		const [entry] = (await read(crew, game)).rounds[0].entries
		expect(entry).toMatchObject({ name: "Sam", handicapIndex: 9, notes: "Mine" })
		await update(crew, game, { playerLimit: 4 }, alex).expect(200)
	})

	test("can add only members of the group", async () => {
		const crew = await newCrew("Pat")
		const stranger = await newPlayer("Stranger")
		const game = await create(crew)
		await answer(crew, game, crew.players[0], IN, stranger).expect(400)
	})

	test("lets the organizer or the group's creator choose a new organizer", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex")
		const [pat, sam, alex] = crew.players
		const stranger = await newPlayer("Stranger")
		const game = await create(crew, {}, sam)
		const choose = (by: Player, organizer: Player) =>
			call(by, "put", `${pathOf(crew, game)}/organizer`, { organizerId: organizer.id })
		await answer(crew, game, alex, IN).expect(200)
		await choose(alex, alex).expect(403)
		await choose(sam, stranger).expect(400)
		await choose(sam, alex).expect(200)
		await choose(sam, sam).expect(403)
		const response = await choose(pat, pat).expect(200)
		expect((response.body as GameDto).organizerId).toBe(pat.id)
	})

	test("keeps games from people who aren't in the group", async () => {
		const crew = await newCrew("Pat")
		const other = await newCrew("Sam")
		const [pat] = crew.players
		const [sam] = other.players
		const game = await create(crew)
		await answer(crew, game, pat, IN).expect(200)
		// Through either group.
		for (const path of [pathOf(crew, game), pathOf(other, game)]) {
			await call(sam, "get", path).expect(404)
			await call(sam, "put", path, { ...setup(crew), refreshCourse: false, version: 1 }).expect(404)
			await call(sam, "put", `${path}/cancelled`, { cancelled: true }).expect(404)
			await call(sam, "delete", path).expect(404)
			await call(sam, "put", `${path}/organizer`, { organizerId: sam.id }).expect(404)
			const entry = `${path}/rounds/${game.rounds[0].id}/entries/${sam.id}`
			await call(sam, "put", entry, IN).expect(404)
		}
		await call(sam, "get", `/groups/${crew.groupId}/games`).expect(404)
		// Members see names, but never contact details.
		expect(JSON.stringify(await read(crew, game))).not.toMatch(/@example|6125550100/)
	})
})

describe("changing the setup", () => {
	test("leaves a game as it was when its course changes, until someone copies it again", async () => {
		const crew = await newCrew("Pat", "Sam")
		const [pat, sam] = crew.players
		const game = await create(crew)
		await answer(crew, game, pat, { ...IN, tee: BLUE }).expect(200)
		await answer(crew, game, sam, IN).expect(200)
		const before = await read(crew, game)
		const [saved] = await db.select().from(rounds)

		await call(pat, "put", `/courses/${crew.course.id}`, {
			...crew.course,
			name: "Renamed",
			tees: [
				{
					...tee("White", "Men"),
					ratingSets: [{ ...tee("White", "Men").ratingSets[0], slope: 99 }],
				},
			],
		}).expect(200)
		expect(await read(crew, game)).toEqual(before)
		expect(await db.select().from(rounds)).toEqual([saved])

		// Another change to the setup keeps the old copy too.
		await update(crew, game, { playerLimit: 20 }).expect(200)
		expect((await read(crew, game)).rounds[0].tees).toHaveLength(3)

		await update(crew, game, { refreshCourse: true, version: 2 }).expect(200)
		const after = await read(crew, game)
		expect(after).toMatchObject({ name: "Renamed, Sat Jun 12", rounds: [{ tees: [WHITE] }] })
		const [{ course }] = await db.select().from(rounds)
		expect(course.tees[0].ratingSets[0].slope).toBe(99)
		// Pat's tee is gone, so Pat has to choose again.
		expect(after.rounds[0].entries.map(({ tee }) => tee)).toEqual([null, WHITE])
	})

	test("keeps one of two simultaneous changes, and keeps the name when it still fits", async () => {
		const crew = await newCrew("Pat")
		const first = await create(crew)
		const second = await create(crew)
		const responses = await Promise.all(
			[4, 6].map((playerLimit) => update(crew, second, { playerLimit })),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([200, 409])
		expect((await read(crew, second)).name).toBe("Bunker Hills, Sat Jun 12 (2)")
		const moved = await update(crew, first, { startsAt: "2100-06-13T08:00" }).expect(200)
		expect((moved.body as GameDto).name).toBe("Bunker Hills, Sun Jun 13")
	})
})

test("a game can't be moved into the past, but one that has started can still be changed", async () => {
	const crew = await newCrew("Pat")
	const game = await create(crew)
	const refused = await update(crew, game, { startsAt: "2026-06-12T08:00" }).expect(400)
	expect(errorMessage(refused)).toContain("still to come")
	expect(await read(crew, game)).toEqual(game)

	await db
		.update(rounds)
		.set({ startsAt: new Date("2026-06-12T13:00:00Z") })
		.where(eq(rounds.id, game.rounds[0].id))
	const started = { startsAt: "2026-06-12T08:00", playerLimit: 9, referenceTee: BLUE }
	const response = await update(crew, game, started).expect(200)
	expect((response.body as GameDto).rounds[0]).toMatchObject({
		startsAt: "2026-06-12T13:00:00.000Z",
		playerLimit: 9,
		referenceTee: BLUE,
	})
})

describe("cancelling and deleting", () => {
	const cancel = (crew: Crew, game: GameDto, by: Player, cancelled = true) =>
		call(by, "put", `${pathOf(crew, game)}/cancelled`, { cancelled })
	const remove = (crew: Crew, game: GameDto, by: Player) => call(by, "delete", pathOf(crew, game))

	test("a cancelled game can't be changed, and comes back with its players", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex")
		const [pat, sam, alex] = crew.players
		const game = await create(crew, {}, sam)
		await answer(crew, game, alex, IN).expect(200)
		const before = await read(crew, game)
		// Being in isn't enough.
		await cancel(crew, game, alex).expect(403)

		const response = await cancel(crew, game, sam).expect(200)
		expect(response.body).toMatchObject({ cancelled: true })
		for (const attempt of [
			answer(crew, game, pat, IN),
			answer(crew, game, alex, OUT),
			update(crew, game, { playerLimit: 9 }, sam),
		]) {
			expect(errorMessage(await attempt.expect(409))).toContain("cancelled")
		}
		const list = await call(alex, "get", `/groups/${crew.groupId}/games`).expect(200)
		expect(list.body).toMatchObject([{ id: game.id, cancelled: true, myStatus: "in" }])

		// The group's creator can do this too.
		await cancel(crew, game, pat, false).expect(200)
		expect(await read(crew, game)).toEqual(before)
		await answer(crew, game, pat, IN).expect(200)
	})

	test("only a cancelled game can be deleted, which frees its name and nothing else", async () => {
		const crew = await newCrew("Pat", "Sam")
		const [pat, sam] = crew.players
		const game = await create(crew)
		const other = await create(crew, { startsAt: "2100-06-13T08:00" })
		for (const each of [game, other]) await answer(crew, each, sam, IN).expect(200)
		expect(errorMessage(await remove(crew, game, pat).expect(409))).toContain(
			"Cancel the game first",
		)
		await cancel(crew, game, pat).expect(200)
		await remove(crew, game, sam).expect(403)
		await remove(crew, game, pat).expect(204)
		await call(pat, "get", pathOf(crew, game)).expect(404)
		expect(await db.select().from(rounds)).toHaveLength(1)
		expect(statuses(await read(crew, other))).toEqual(["Sam in"])
		expect((await create(crew)).name).toBe(game.name)
	})
})

describe("when a member leaves the group", () => {
	test("frees their place in games to come, keeps games played, and passes on their games", async () => {
		const crew = await newCrew("Pat", "Sam", "Alex", "Jo")
		const [pat, sam, alex, jo] = crew.players
		const played = await create(crew, {}, sam)
		const next = await create(crew, { playerLimit: 2 }, sam)
		for (const game of [played, next]) {
			for (const player of [sam, alex, jo]) await answer(crew, game, player, IN).expect(200)
		}
		await reschedule(played, -24)
		await call(sam, "post", `/groups/${crew.groupId}/leave`, { successorId: null }).expect(204)
		expect(await read(crew, next)).toMatchObject({ organizerId: pat.id })
		expect(statuses(await read(crew, next))).toEqual(["Alex in", "Jo in", "Sam out"])
		expect(statuses(await read(crew, played))).toEqual(["Sam in", "Alex in", "Jo in"])

		// The creator's games go to whoever takes over the group.
		await call(pat, "post", `/groups/${crew.groupId}/leave`, { successorId: jo.id }).expect(204)
		expect(await read(crew, next, alex)).toMatchObject({ organizerId: jo.id })

		await call(jo, "put", `${pathOf(crew, next)}/organizer`, { organizerId: alex.id }).expect(200)
		await request(app.getHttpServer())
			.delete(`/groups/${crew.groupId}/members/${alex.id}`)
			.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: jo.cookie })
			.expect(200)
		expect(await read(crew, next, jo)).toMatchObject({ organizerId: jo.id })
		expect(statuses(await read(crew, next, jo))).toEqual(["Jo in", "Sam out", "Alex out"])
	})
})

test("the group's list shows each game once, with the player's own answer", async () => {
	const crew = await newCrew("Pat", "Sam", "Alex")
	const [pat, sam, alex] = crew.players
	const later = await create(crew, { startsAt: "2100-06-19T08:00" })
	const sooner = await create(crew, { playerLimit: 2 })
	for (const player of [sam, alex, pat]) await answer(crew, sooner, player, IN).expect(200)
	const response = await call(pat, "get", `/groups/${crew.groupId}/games`).expect(200)
	expect(response.body as GameSummaryDto[]).toEqual([
		{
			id: sooner.id,
			name: "Bunker Hills, Sat Jun 12",
			startsAt: "2100-06-12T13:00:00.000Z",
			timeZone: "America/Chicago",
			playerCount: 2,
			playerLimit: 2,
			myStatus: "waitlisted",
			cancelled: false,
		},
		{
			id: later.id,
			name: "Bunker Hills, Sat Jun 19",
			startsAt: "2100-06-19T13:00:00.000Z",
			timeZone: "America/Chicago",
			playerCount: 0,
			playerLimit: null,
			myStatus: null,
			cancelled: false,
		},
	])
})

describe("pairings", () => {
	const pathTo = (crew: Crew, game: GameDto) =>
		`${pathOf(crew, game)}/rounds/${game.rounds[0].id}/pairings`
	const change = (
		crew: Crew,
		game: GameDto,
		changes: object[],
		by = crew.players[0],
		version = game.rounds[0].pairingsVersion,
	) => call(by, "put", pathTo(crew, game), { pairings: changes, version })
	const make = (crew: Crew, game: GameDto, options: object = {}, by = crew.players[0]) =>
		call(by, "post", `${pathTo(crew, game)}/generate`, {
			method: "random",
			interval: 10,
			version: game.rounds[0].pairingsVersion,
			...options,
		})
	const pairing = (time: string, ...players: (Player | null)[]): PairingChangeDto => ({
		id: null,
		time,
		slots: [0, 1, 2, 3].map((slot) => players[slot]?.id ?? null),
	})
	/** Each pairing's time in UTC and its players, such as "13:10 Pat - Sam -". */
	const shown = ({ rounds: [{ entries, pairings }] }: GameDto) =>
		pairings.map(({ startsAt, slots }) =>
			[
				startsAt.slice(11, 16),
				...slots.map((id) => entries.find(({ playerId }) => playerId === id)?.name ?? "-"),
			].join(" "),
		)

	/** A crew and a game that they are all in. */
	async function newField(names: string[], setup?: Partial<CreateGameDto>) {
		const crew = await newCrew(...names)
		const game = await create(crew, setup)
		for (const [i, player] of crew.players.entries()) {
			await answer(crew, game, player, { ...IN, handicapIndex: i }).expect(200)
		}
		return { crew, game: await read(crew, game) }
	}

	test("are arranged by hand, and a pairing that stays keeps its ID", async () => {
		const { crew, game } = await newField(["Pat", "Sam", "Alex", "Jo", "Lee"])
		const [pat, sam, alex, jo, lee] = crew.players
		const response = await change(crew, game, [
			pairing("08:10", alex, null, jo),
			pairing("08:00", pat, sam),
		]).expect(200)
		const first = response.body as GameDto
		expect(shown(first)).toEqual(["13:00 Pat Sam - -", "13:10 Alex - Jo -"])

		// Swaps two players, which would briefly put both in one slot.
		const [{ id }, removed] = first.rounds[0].pairings
		await change(crew, first, [{ ...pairing("08:05", sam, pat, lee, alex), id }], jo).expect(200)
		const second = await read(crew, game)
		expect(shown(second)).toEqual(["13:05 Sam Pat Lee Alex"])
		expect(second.rounds[0]).toMatchObject({ pairings: [{ id }], pairingsVersion: 3 })

		for (const [changes, status, message] of [
			[[{ ...pairing("08:00"), id: removed.id }], 400, "doesn't exist"],
			[[pairing("08:00", pat, pat)], 409, "only one pairing"],
			[[pairing("08:00", await newPlayer("Stranger"))], 409, "in the game"],
			[[pairing("07:59", pat)], 400, "before the first tee time"],
			[[pairing("8:00", pat)], 400, "tee time"],
			[[{ ...pairing("08:00"), slots: [pat.id] }], 400, ""],
			[[{ ...pairing("08:00"), slots: [1, null, null, null] }], 400, "Choose players"],
		] as const) {
			const refused = await change(crew, second, [...changes]).expect(status)
			expect(errorMessage(refused)).toContain(message)
		}
		expect(await read(crew, game)).toEqual(second)
	})

	test("keep one of two simultaneous changes", async () => {
		const { crew, game } = await newField(["Pat", "Sam"])
		const [pat, sam] = crew.players
		const responses = await Promise.all([
			change(crew, game, [pairing("08:00", pat)]),
			change(crew, game, [pairing("08:00", sam)]),
			make(crew, game),
		])
		expect(responses.map(({ status }) => status).sort()).toEqual([200, 409, 409])
		expect((await read(crew, game)).rounds[0].pairings).toHaveLength(1)
	})

	test("are made for everyone who is in, replacing the ones before", async () => {
		const names = ["Pat", "Sam", "Alex", "Jo", "Lee", "Kim"]
		const { crew, game } = await newField(names, { teamSize: 4 })
		await answer(crew, game, crew.players[5], OUT).expect(200)
		const random = (await make(crew, game, { interval: 8 }).expect(200)).body as GameDto
		const { pairings: made } = random.rounds[0]
		expect(made.map(({ startsAt }) => startsAt.slice(11, 16))).toEqual(["13:00", "13:08"])
		expect(
			made
				.flatMap(({ slots }) => slots)
				.filter(Boolean)
				.sort(),
		).toEqual(
			crew.players
				.slice(0, 5)
				.map(({ id }) => id)
				.sort(),
		)

		const tiers = (await make(crew, random, { method: "abcd" }).expect(200)).body as GameDto
		const names1 = shown(tiers).map((line) => line.split(" ").slice(1))
		expect(names1.map(([a]) => a).sort()).toEqual(["Pat", "Sam"])
		expect(names1.map(([, b]) => b).sort()).toEqual(["Alex", "Jo"])
		expect(names1.map(([, , c]) => c)).toEqual(["Lee", "-"])
		expect(await db.select().from(pairings)).toHaveLength(2)
	})

	test("can only be ABCD for teams of four whose indexes are known", async () => {
		const { crew, game } = await newField(["Pat", "Sam"], { teamSize: 2 })
		const refused = await make(crew, game, { method: "abcd" }).expect(400)
		expect(errorMessage(refused)).toContain("teams of four")
		await update(crew, game, { teamSize: 4 }).expect(200)
		await answer(crew, game, crew.players[1], { ...IN, handicapIndex: null }).expect(200)
		const unknown = await make(crew, game, { method: "abcd" }).expect(400)
		expect(errorMessage(unknown)).toContain("Add: Sam.")
		await make(crew, game, { interval: 0 }).expect(400)
		await make(crew, await create(crew)).expect(400)
	})

	test("lose a player who drops out or leaves the group, and nobody else", async () => {
		const { crew, game } = await newField(["Pat", "Sam", "Alex", "Jo"], { playerLimit: 4 })
		const [pat, sam, alex, jo] = crew.players
		await change(crew, game, [pairing("08:00", pat, sam, alex, jo)]).expect(200)
		await answer(crew, game, sam, OUT).expect(200)
		await call(alex, "post", `/groups/${crew.groupId}/leave`, { successorId: null }).expect(204)
		expect(shown(await read(crew, game))).toEqual(["13:00 Pat - - Jo"])
		// Coming back doesn't bring the slot back, but changing details keeps it.
		await answer(crew, game, sam, IN).expect(200)
		await answer(crew, game, jo, { ...IN, tee: BLUE, handicapIndex: 20 }).expect(200)
		expect(shown(await read(crew, game))).toEqual(["13:00 Pat - - Jo"])
	})

	test("move with the first tee time", async () => {
		const { crew, game } = await newField(["Pat", "Sam"])
		const [pat, sam] = crew.players
		await change(crew, game, [pairing("08:00", pat), pairing("08:20", sam)]).expect(200)
		// To winter, when the course is an hour further behind.
		await update(crew, game, { startsAt: "2100-12-11T09:30" }).expect(200)
		const { rounds } = await read(crew, game)
		expect(rounds[0].pairings.map(({ startsAt }) => startsAt)).toEqual([
			"2100-12-11T15:30:00.000Z",
			"2100-12-11T15:50:00.000Z",
		])
	})

	test.each(["07:00", "09:00"])(
		"refuse changes that were started before the first tee time moved to %s",
		async (time) => {
			const { crew, game } = await newField(["Pat", "Sam"])
			const [pat, sam] = crew.players
			const changes = [pairing("08:00", pat), pairing("08:10", sam)]
			const opened = (await change(crew, game, changes).expect(200)).body as GameDto
			await update(crew, game, { startsAt: `2100-06-12T${time}` }).expect(200)
			const moved = await read(crew, game)
			const refused = await change(crew, opened, changes).expect(409)
			expect(errorMessage(refused)).toContain("changed the pairings")
			await make(crew, opened).expect(409)
			expect(await read(crew, game)).toEqual(moved)
		},
	)

	test("can be changed after play starts, but not once the game is cancelled", async () => {
		const { crew, game } = await newField(["Pat", "Sam"])
		const [pat, sam] = crew.players
		await db
			.update(rounds)
			.set({ startsAt: new Date("2026-06-12T13:00:00Z") })
			.where(eq(rounds.id, game.rounds[0].id))
		const started = (await change(crew, game, [pairing("08:00", pat, sam)]).expect(200))
			.body as GameDto
		expect(shown(started)).toEqual(["13:00 Pat Sam - -"])
		await call(pat, "put", `${pathOf(crew, game)}/cancelled`, { cancelled: true }).expect(200)
		await change(crew, started, []).expect(409)
		await make(crew, started).expect(409)
		// Deleting the game removes them.
		await call(pat, "delete", pathOf(crew, game)).expect(204)
		expect(await db.select().from(pairings)).toEqual([])
	})

	test("are changed only by the organizer and players who are in", async () => {
		const { crew, game } = await newField(["Pat", "Sam"])
		const [pat, sam] = crew.players
		await answer(crew, game, sam, OUT).expect(200)
		await change(crew, game, [pairing("08:00", pat)], sam).expect(403)
		await make(crew, game, {}, sam).expect(403)
		const other = await newCrew("Lee")
		const [lee] = other.players
		await change(crew, game, [], lee).expect(404)
		await make(crew, game, {}, lee).expect(404)
		await change(other, game, [], lee).expect(404)
		// A round of another game.
		const own = await create(other)
		await change(other, { ...own, rounds: game.rounds }, [], lee).expect(404)
	})
})

test("a player's own list has the games they're in, from all groups, with their tee time", async () => {
	const crew = await newCrew("Pat", "Sam")
	const [pat, sam] = crew.players
	const other = await newCrew("Lee")
	await db
		.insert(memberships)
		.values({ groupId: other.groupId, userId: pat.id, joinedAt: new Date() })
	const later = await create(crew, { startsAt: "2100-06-19T08:00" })
	const sooner = await create(other)
	const unanswered = await create(crew, { startsAt: "2100-06-20T08:00" })
	const cancelled = await create(crew)
	const over = await create(crew)
	for (const game of [later, cancelled, over]) await answer(crew, game, pat, IN).expect(200)
	await answer(other, sooner, pat, IN).expect(200)
	await answer(crew, unanswered, pat, OUT).expect(200)
	await call(pat, "put", `${pathOf(crew, cancelled)}/cancelled`, { cancelled: true }).expect(200)
	await reschedule(over, -25)
	await call(pat, "put", `${pathOf(crew, later)}/rounds/${later.rounds[0].id}/pairings`, {
		pairings: [{ id: null, time: "08:30", slots: [null, pat.id, null, null] }],
		version: 1,
	}).expect(200)

	expect((await call(pat, "get", "/games").expect(200)).body).toEqual([
		{
			id: sooner.id,
			groupId: other.groupId,
			groupName: "Crew of Lee",
			name: "Bunker Hills, Sat Jun 12",
			startsAt: "2100-06-12T13:00:00.000Z",
			teeTime: null,
			timeZone: "America/Chicago",
		},
		{
			id: later.id,
			groupId: crew.groupId,
			groupName: "Crew of Pat",
			name: "Bunker Hills, Sat Jun 19",
			startsAt: "2100-06-19T13:00:00.000Z",
			teeTime: "2100-06-19T13:30:00.000Z",
			timeZone: "America/Chicago",
		},
	])
	expect((await call(sam, "get", "/games").expect(200)).body).toEqual([])
})

describe("scores", () => {
	const pathTo = (crew: Crew, game: GameDto) =>
		`${pathOf(crew, game)}/rounds/${game.rounds[0].id}/scores`
	const readScores = async (crew: Crew, game: GameDto, by = crew.players[0]) =>
		(await call(by, "get", pathTo(crew, game)).expect(200)).body as ScoreboardDto
	const score = (
		crew: Crew,
		game: GameDto,
		by: Player,
		change: Partial<Record<keyof ChangeScoreDto, unknown>>,
	) =>
		call(by, "post", pathTo(crew, game), {
			id: randomUUID(),
			playerId: by.id,
			hole: 1,
			version: 0,
			...change,
		})
	/** Scores the first hole of a player, as the scoreboard has it. */
	const first = async (crew: Crew, game: GameDto, player: Player) =>
		(await readScores(crew, game)).cards.find(({ playerId }) => playerId === player.id)?.scores[0]

	/** Pat organizes without playing, Sam and Alex are in, and Jo is only in the group. */
	async function newRound() {
		const crew = await newCrew("Pat", "Sam", "Alex", "Jo")
		const game = await create(crew)
		const [pat, sam, alex, jo] = crew.players
		for (const player of [sam, alex]) await answer(crew, game, player, IN).expect(200)
		return { crew, game, pat, sam, alex, jo }
	}

	test("start unplayed, and keep strokes, pickups, and cleared holes apart", async () => {
		const { crew, game, sam, alex, jo } = await newRound()
		const before = await readScores(crew, game, jo)
		expect(before.game.canManage).toBe(false)
		expect(before.tees).toEqual(crew.course.tees)
		const unplayed = Array<HoleScoreDto>(18).fill({ value: "unplayed", version: 0 })
		expect(before.cards).toEqual([
			{ playerId: sam.id, scores: unplayed },
			{ playerId: alex.id, scores: unplayed },
		])

		// One player keeps score for another.
		const saved = await score(crew, game, sam, { playerId: alex.id, hole: 1, value: 5 }).expect(200)
		expect(saved.body).toEqual({ value: 5, version: 1 })
		await score(crew, game, sam, { playerId: alex.id, hole: 2, value: "pickup" }).expect(200)
		await score(crew, game, sam, { playerId: alex.id, hole: 18, value: 3 }).expect(200)
		await score(crew, game, sam, {
			playerId: alex.id,
			hole: 18,
			value: "unplayed",
			version: 1,
		}).expect(200)
		const after = await readScores(crew, game, jo)
		expect(after.cards[0].scores).toEqual(unplayed)
		expect(after.cards[1].scores).toEqual([
			{ value: 5, version: 1 },
			{ value: "pickup", version: 1 },
			...unplayed.slice(3),
			{ value: "unplayed", version: 2 },
		])
	})

	test("a change that is sent again is made once", async () => {
		const { crew, game, sam } = await newRound()
		const change = { id: randomUUID(), value: 5 }
		const responses = await Promise.all([
			score(crew, game, sam, change),
			score(crew, game, sam, change),
		])
		for (const { status, body } of responses) {
			expect([status, body]).toEqual([200, { value: 5, version: 1 }])
		}
		await score(crew, game, sam, { value: 4, version: 1 }).expect(200)
		// Arriving late doesn't bring the old score back.
		expect((await score(crew, game, sam, change).expect(200)).body).toEqual({
			value: 5,
			version: 1,
		})
		expect(await first(crew, game, sam)).toEqual({ value: 4, version: 2 })
		expect(await db.select().from(scoreChanges)).toHaveLength(2)
		await score(crew, game, sam, { ...change, hole: 2 }).expect(400)
	})

	test("a change to a score that the player hadn't seen is refused, unless they agree", async () => {
		const { crew, game, sam, alex } = await newRound()
		const both = await Promise.all([
			score(crew, game, sam, { value: 5 }),
			score(crew, game, alex, { playerId: sam.id, value: 6 }),
		])
		expect(both.map(({ status }) => status).sort()).toEqual([200, 409])
		const current = await first(crew, game, sam)
		expect(current).toEqual({ value: both[0].status === 200 ? 5 : 6, version: 1 })
		const same = await score(crew, game, alex, { playerId: sam.id, value: current?.value })
		expect([same.status, same.body]).toEqual([200, current])
	})

	test("records who made each change, and whether they were the organizer", async () => {
		const { crew, game, pat, sam } = await newRound()
		await score(crew, game, sam, { value: 5 }).expect(200)
		await score(crew, game, pat, { playerId: sam.id, value: 6, version: 1 }).expect(200)
		const changes = await db.select().from(scoreChanges).orderBy(scoreChanges.version)
		expect(changes).toMatchObject([
			{ hole: 1, status: "strokes", strokes: 5, version: 1, changedBy: sam.id, byOrganizer: false },
			{ hole: 1, status: "strokes", strokes: 6, version: 2, changedBy: pat.id, byOrganizer: true },
		])
	})

	test("can be changed only by the organizer and players who are in", async () => {
		const { crew, game, pat, sam, jo } = await newRound()
		const outsider = (await newCrew("Lee")).players[0]
		await call(outsider, "get", pathTo(crew, game)).expect(404)
		await score(crew, game, outsider, { playerId: sam.id, value: 4 }).expect(404)
		await score(crew, game, jo, { playerId: sam.id, value: 4 }).expect(403)
		const notIn = await score(crew, game, pat, { playerId: jo.id, value: 4 }).expect(409)
		expect(errorMessage(notIn)).toContain("isn't in this game")

		// A round of another game, even in the same group.
		const other = await create(crew)
		const wrongRound = `${pathOf(crew, game)}/rounds/${other.rounds[0].id}/scores`
		await call(pat, "get", wrongRound).expect(404)
		const body = { id: randomUUID(), playerId: sam.id, hole: 1, value: 4, version: 0 }
		await call(pat, "post", wrongRound, body).expect(409)

		await call(pat, "put", `${pathOf(crew, game)}/cancelled`, { cancelled: true }).expect(200)
		await score(crew, game, sam, { value: 4 }).expect(409)
		expect(await first(crew, game, sam)).toEqual({ value: "unplayed", version: 0 })
	})

	test.each([
		{ value: 0 },
		{ value: 19 },
		{ value: 4.5 },
		{ value: "4" },
		{ value: null },
		{ value: 4, hole: 0 },
		{ value: 4, hole: 19 },
		{ value: 4, id: "1" },
	])("%j is refused", async (change) => {
		const { crew, game, sam } = await newRound()
		await score(crew, game, sam, change).expect(400)
	})

	test("stay with the player through new pairings and dropping out, and go with the game", async () => {
		const { crew, game, pat, sam } = await newRound()
		await score(crew, game, sam, { value: 5 }).expect(200)
		await call(pat, "post", `${pathOf(crew, game)}/rounds/${game.rounds[0].id}/pairings/generate`, {
			method: "random",
			interval: 10,
			version: 1,
		}).expect(200)
		expect(await first(crew, game, sam)).toEqual({ value: 5, version: 1 })
		await answer(crew, game, sam, OUT).expect(200)
		expect(await first(crew, game, sam)).toBeUndefined()
		await answer(crew, game, sam, IN).expect(200)
		expect(await first(crew, game, sam)).toEqual({ value: 5, version: 1 })

		await call(pat, "put", `${pathOf(crew, game)}/cancelled`, { cancelled: true }).expect(200)
		await call(pat, "delete", pathOf(crew, game)).expect(204)
		expect(await db.select().from(scoreChanges)).toEqual([])
	})
})
