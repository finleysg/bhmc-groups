import { randomUUID } from "node:crypto"

import type { INestApplication } from "@nestjs/common"
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger"
import { eq } from "drizzle-orm"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

import { SessionsService } from "../src/auth/sessions.service.js"
import { DatabaseService } from "../src/database/database.service.js"
import { migrateDatabase } from "../src/database/migrate.js"
import {
	emailOutbox,
	groups,
	invitations,
	memberships,
	sessions,
	users,
} from "../src/database/schema.js"
import type { GroupDto, ReceivedInvitationDto } from "../src/groups/groups.dto.js"
import type { Email } from "../src/mail/mail.service.js"
import { OutboxService } from "../src/mail/outbox.service.js"
import { createDatabase, startApp } from "./support.js"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const sendMail = vi.fn<(email: Email) => Promise<void>>()
let app: INestApplication<App>
let db: DatabaseService["db"]

beforeAll(async () => {
	const url = await createDatabase("groups_groups_test")
	await migrateDatabase(url)
	app = await startApp(url, sendMail)
	db = app.get(DatabaseService).db
})

afterAll(async () => {
	await app?.close()
})

beforeEach(async () => {
	await app.get(OutboxService).deliver()
	sendMail.mockReset().mockResolvedValue()
	for (const table of [emailOutbox, invitations, memberships, groups, sessions, users]) {
		await db.delete(table)
	}
})

interface Player {
	id: string
	email: string
	cookie: string
}

async function newPlayer(
	name: string | null,
	details: Partial<typeof users.$inferInsert> = {},
): Promise<Player> {
	const id = randomUUID()
	const email = `${(name ?? "new").toLowerCase()}@example.com`
	await db.insert(users).values({ id, email, name, createdAt: new Date(), ...details })
	const token = await db.transaction((tx) => app.get(SessionsService).create(tx, id), {
		isolationLevel: "read committed",
	})
	return { id, email, cookie: `__Host-session=${token}` }
}

type Method = "get" | "post" | "put" | "patch" | "delete"

function call(player: Player | undefined, method: Method, path: string, body?: object) {
	return request(app.getHttpServer())
		[method](path)
		.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: player?.cookie ?? "" })
		.send(body)
}

const errorMessage = (response: request.Response) => (response.body as { message: string }).message

async function createGroup(player: Player, name = "Tuesday Crew"): Promise<GroupDto> {
	return (await call(player, "post", "/groups", { name }).expect(201)).body as GroupDto
}

const invite = (from: Player, { id }: GroupDto, email: string) =>
	call(from, "post", `/groups/${id}/invitations`, { email })
const accept = (player: Player, { id }: GroupDto) =>
	call(player, "post", `/invitations/${id}/accept`)
const leave = (player: Player, { id }: GroupDto, successorId: string | null = null) =>
	call(player, "post", `/groups/${id}/leave`, { successorId })
const remove = (by: Player, { id }: GroupDto, member: Player) =>
	call(by, "delete", `/groups/${id}/members/${member.id}`)

async function read(player: Player, { id }: GroupDto): Promise<GroupDto> {
	return (await call(player, "get", `/groups/${id}`).expect(200)).body as GroupDto
}

async function received(player: Player): Promise<ReceivedInvitationDto[]> {
	return (await call(player, "get", "/invitations").expect(200)).body as ReceivedInvitationDto[]
}

async function join(group: GroupDto, from: Player, ...players: Player[]) {
	for (const player of players) {
		await invite(from, group, player.email).expect(201)
		await accept(player, group).expect(200)
	}
}

/** Makes every invitation sent so far look older. */
async function age(milliseconds: number) {
	for (const { id, createdAt, expiresAt } of await db.select().from(invitations)) {
		await db
			.update(invitations)
			.set({
				createdAt: new Date(createdAt.getTime() - milliseconds),
				expiresAt: new Date(expiresAt.getTime() - milliseconds),
			})
			.where(eq(invitations.id, id))
	}
}

describe("creating a group", () => {
	test("makes the player its creator and first member", async () => {
		const pat = await newPlayer("Pat", { handicapIndex: 12.3 })
		const group = await createGroup(pat, "  Tuesday   Crew ")
		expect(group).toEqual({
			id: expect.any(String) as string,
			name: "Tuesday Crew",
			creatorId: pat.id,
			members: [{ id: pat.id, name: "Pat", handicapIndex: 12.3, email: null, phone: null }],
			sentInvitations: [],
		})
		const list = await call(pat, "get", "/groups").expect(200)
		expect(list.body).toEqual([{ id: group.id, name: "Tuesday Crew", memberCount: 1 }])
	})

	test("refuses a name that differs only by case, accents, or spaces", async () => {
		const pat = await newPlayer("Pat")
		await createGroup(pat, "José's Crew")
		for (const name of ["José's Crew", "JOSE'S CREW", " josé's  crew "]) {
			const response = await call(pat, "post", "/groups", { name }).expect(409)
			expect(errorMessage(response)).toContain("already has that name")
		}
	})

	test("lets only one of two simultaneous groups have a name", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const responses = await Promise.all(
			[pat, sam].map((player) => call(player, "post", "/groups", { name: "Tuesday Crew" })),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([201, 409])
	})

	test("needs a group name and a player name", async () => {
		const pat = await newPlayer("Pat")
		for (const name of ["  ", "x".repeat(61), null]) {
			await call(pat, "post", "/groups", { name }).expect(400)
		}
		const unnamed = await newPlayer(null)
		await call(unnamed, "post", "/groups", { name: "Tuesday Crew" }).expect(400)
	})
})

describe("privacy", () => {
	test("keeps every group endpoint from people who aren't members", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const invited = await newPlayer("Alex")
		const former = await newPlayer("Former")
		const stranger = await newPlayer("Stranger")
		const group = await createGroup(pat)
		await join(group, pat, sam, former)
		await remove(pat, group, former).expect(200)
		const withInvitation = (await invite(pat, group, invited.email).expect(201)).body as GroupDto

		// From the API description, so an endpoint added later is covered too.
		const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build())
		const endpoints = Object.entries(paths)
			.filter(([path]) => path.startsWith("/groups/{groupId}"))
			.flatMap(([path, item]) => Object.keys(item).map((method) => [method as Method, path]))
		expect(endpoints.length).toBeGreaterThanOrEqual(5)

		for (const [method, template] of endpoints as [Method, string][]) {
			const path = template
				.replace("{groupId}", group.id)
				.replace("{memberId}", sam.id)
				.replace("{invitationId}", withInvitation.sentInvitations[0].id)
				.replace("{playerId}", sam.id)
				.replace(/\{(gameId|roundId)\}/g, randomUUID())
			const body = {
				email: "new@example.com",
				successorId: sam.id,
				courseId: randomUUID(),
				startsAt: "2027-06-12T08:00",
				playerLimit: null,
				signupDeadline: null,
				referenceTee: { tee: "White", rating: "Men" },
				refreshCourse: false,
				version: 1,
				organizerId: sam.id,
				cancelled: true,
				status: "out",
				tee: null,
				handicapIndex: null,
				notes: "",
				teamSize: 1,
				pairings: [],
				method: "random",
				interval: 10,
				id: randomUUID(),
				playerId: sam.id,
				hole: 1,
				value: 4,
			}
			for (const outsider of [stranger, invited, former]) {
				const response = await call(outsider, method, path, body)
				expect([method, template, response.status]).toEqual([method, template, 404])
				// The same as for a group that doesn't exist.
				const missing = await call(outsider, method, path.replace(group.id, randomUUID()), body)
				expect(missing.body).toEqual(response.body)
			}
			await call(undefined, method, path, body).expect(401)
		}
		for (const outsider of [stranger, invited, former]) {
			expect((await call(outsider, "get", "/groups").expect(200)).body).toEqual([])
		}
		expect(await read(pat, group)).toEqual(withInvitation)
	})

	test("shows contact details only when the player shares them", async () => {
		const pat = await newPlayer("Pat", { phone: "6125550100", shareEmail: true })
		const sam = await newPlayer("Sam", { phone: "6125550111", sharePhone: true })
		const alex = await newPlayer("Alex", { phone: "6125550122" })
		const group = await createGroup(pat)
		await join(group, pat, sam, alex)

		for (const player of [pat, sam, alex]) {
			const { members } = await read(player, group)
			expect(members).toEqual([
				{ id: alex.id, name: "Alex", handicapIndex: null, email: null, phone: null },
				{ id: pat.id, name: "Pat", handicapIndex: null, email: pat.email, phone: null },
				{ id: sam.id, name: "Sam", handicapIndex: null, email: null, phone: "6125550111" },
			])
		}
	})

	test("shows an invited address only to the member who typed it", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		const response = await invite(sam, group, " New@Example.com ").expect(201)
		expect(response.body).toMatchObject({ sentInvitations: [{ email: "new@example.com" }] })
		expect((await read(pat, group)).sentInvitations).toEqual([])
	})
})

describe("invitations", () => {
	test("are emailed, and accepted by whoever signs in with that address", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await invite(pat, group, sam.email).expect(201)
		await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce())
		const email = sendMail.mock.lastCall![0]
		expect(email).toMatchObject({
			to: sam.email,
			subject: "Pat invited you to Tuesday Crew",
		})
		expect(email.text).toContain("https://groups.test")

		expect(await received(alex)).toEqual([])
		await accept(alex, group).expect(404)
		expect(await received(sam)).toEqual([
			{ groupId: group.id, groupName: "Tuesday Crew", invitedBy: "Pat" },
		])
		const joined = await accept(sam, group).expect(200)
		expect((joined.body as GroupDto).members.map(({ name }) => name)).toEqual(["Pat", "Sam"])
		expect(await received(sam)).toEqual([])
		await accept(sam, group).expect(404)
	})

	test("can be sent by any member, and one answer settles them all", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		await invite(pat, group, alex.email).expect(201)
		await age(MINUTE)
		await invite(sam, group, alex.email).expect(201)
		expect(await received(alex)).toEqual([
			{ groupId: group.id, groupName: "Tuesday Crew", invitedBy: "Sam" },
		])
		await call(alex, "post", `/invitations/${group.id}/decline`).expect(204)
		expect(await received(alex)).toEqual([])
		await accept(alex, group).expect(404)
		expect((await read(pat, group)).sentInvitations).toEqual([])
	})

	test("stop working when they expire or are cancelled by the member who sent them", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await join(group, pat, sam)

		await invite(pat, group, alex.email).expect(201)
		const [{ id }] = (await read(pat, group)).sentInvitations
		const path = `/groups/${group.id}/invitations/${id}`
		await call(sam, "delete", path).expect(404)
		await call(pat, "delete", path).expect(200)
		await accept(alex, group).expect(404)

		await age(10 * MINUTE)
		await invite(pat, group, alex.email).expect(201)
		await age(30 * DAY)
		expect(await received(alex)).toEqual([])
		expect((await read(pat, group)).sentInvitations).toEqual([])
		await accept(alex, group).expect(404)
	})

	test("can be sent again after ten minutes, without leaving two", async () => {
		const pat = await newPlayer("Pat")
		const group = await createGroup(pat)
		await invite(pat, group, "sam@example.com").expect(201)
		await invite(pat, group, "sam@example.com").expect(429)
		await age(10 * MINUTE)
		const response = await invite(pat, group, "sam@example.com").expect(201)
		expect((response.body as GroupDto).sentInvitations).toHaveLength(1)
		await vi.waitFor(() => expect(sendMail).toHaveBeenCalledTimes(2))
	})

	test("are limited per player per day, across groups", async () => {
		const pat = await newPlayer("Pat")
		const group = await createGroup(pat)
		const other = await createGroup(pat, "Other")
		await invite(pat, group, "sam@example.com").expect(201)
		const [row] = await db.select().from(invitations)
		await db.insert(invitations).values(
			Array.from({ length: 49 }, (_, i) => ({
				...row,
				id: randomUUID(),
				email: `player${i}@example.com`,
			})),
		)
		await invite(pat, other, "alex@example.com").expect(429)
		await age(DAY)
		await invite(pat, other, "alex@example.com").expect(201)
	})

	test("aren't sent to members or to addresses that aren't valid", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		await invite(pat, group, "SAM@example.com").expect(409)
		await invite(pat, group, pat.email).expect(409)
		await invite(pat, group, "sam").expect(400)
	})

	test("can be sent and answered by many groups at the same time", async () => {
		const sam = await newPlayer("Sam")
		const creators = await Promise.all(Array.from({ length: 10 }, (_, i) => newPlayer(`P${i}`)))
		const all = await Promise.all(creators.map((player, i) => createGroup(player, `Crew ${i}`)))
		const inviteAll = async (email: string) => {
			const sent = await Promise.all(all.map((group, i) => invite(creators[i], group, email)))
			expect(sent.map(({ status }) => status)).toEqual(all.map(() => 201))
		}
		for (let i = 0; i < 5; i++) await inviteAll(`new${i}@example.com`)
		await inviteAll(sam.email)
		const answers = await Promise.all(all.map((group) => accept(sam, group)))
		expect(answers.map(({ status }) => status)).toEqual(all.map(() => 200))
	})

	test("don't affect someone who is already in the group under another address", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		const joinedAt = new Date("2026-06-01T12:00:00Z")
		await db.update(memberships).set({ joinedAt }).where(eq(memberships.userId, sam.id))
		await invite(pat, group, "sam2@example.com").expect(201)
		await db.update(users).set({ email: "sam2@example.com" }).where(eq(users.id, sam.id))

		expect(await received(sam)).toEqual([])
		await accept(sam, group).expect(200)
		const [membership] = await db.select().from(memberships).where(eq(memberships.userId, sam.id))
		expect(membership).toMatchObject({ joinedAt, endedAt: null })
		expect((await read(pat, group)).sentInvitations).toEqual([])
	})

	test("stop being emailed after five a day to one address, but still arrive", async () => {
		const sam = await newPlayer("Sam")
		for (let i = 0; i < 6; i++) {
			const player = await newPlayer(`P${i}`)
			await invite(player, await createGroup(player, `Crew ${i}`), sam.email).expect(201)
		}
		await app.get(OutboxService).deliver()
		expect(sendMail).toHaveBeenCalledTimes(5)
		expect(await received(sam)).toHaveLength(6)

		await age(DAY)
		const alex = await newPlayer("Alex")
		await invite(alex, await createGroup(alex), sam.email).expect(201)
		await app.get(OutboxService).deliver()
		expect(sendMail).toHaveBeenCalledTimes(6)
	})

	test("need a name to accept", async () => {
		const pat = await newPlayer("Pat")
		const unnamed = await newPlayer(null)
		const group = await createGroup(pat)
		await invite(pat, group, unnamed.email).expect(201)
		await accept(unnamed, group).expect(400)
		await db.update(users).set({ name: "Sam" }).where(eq(users.id, unnamed.id))
		await accept(unnamed, group).expect(200)
	})
})

describe("leaving and removing", () => {
	test("lets a member leave and come back when invited again", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		await leave(sam, group).expect(204)
		await leave(sam, group).expect(404)
		expect((await read(pat, group)).members).toHaveLength(1)
		await age(10 * MINUTE)
		await join(group, pat, sam)
		expect((await read(sam, group)).members).toHaveLength(2)
	})

	test("lets only the creator remove someone, and not themselves", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await join(group, pat, sam, alex)
		await remove(sam, group, alex).expect(403)
		await remove(sam, group, pat).expect(403)
		await remove(pat, group, pat).expect(400)
		const response = await remove(pat, group, sam).expect(200)
		expect((response.body as GroupDto).members.map(({ name }) => name)).toEqual(["Alex", "Pat"])
		await remove(pat, group, sam).expect(404)
	})

	test("cancels invitations that would let a removed member back in", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await join(group, pat, sam)
		// One that Sam sent, and one to an address that Sam started using later.
		await invite(sam, group, alex.email).expect(201)
		await invite(pat, group, "sam2@example.com").expect(201)
		await db.update(users).set({ email: "sam2@example.com" }).where(eq(users.id, sam.id))
		await remove(pat, group, sam).expect(200)
		await accept(sam, group).expect(404)
		await accept(alex, group).expect(404)
	})

	test("makes the creator choose who takes over", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const stranger = await newPlayer("Stranger")
		const group = await createGroup(pat)
		await join(group, pat, sam, alex)
		for (const successor of [null, pat.id, stranger.id, "someone"]) {
			await leave(pat, group, successor).expect(400)
		}
		expect((await read(pat, group)).members).toHaveLength(3)

		await leave(pat, group, sam.id).expect(204)
		await call(pat, "get", `/groups/${group.id}`).expect(404)
		expect(await read(alex, group)).toMatchObject({ creatorId: sam.id })
		await remove(sam, group, alex).expect(200)
	})

	test("never leaves a group with a creator who isn't a member", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const alex = await newPlayer("Alex")
		const group = await createGroup(pat)
		await join(group, pat, sam, alex)
		const [byPat, bySam] = await Promise.all([leave(pat, group, sam.id), leave(sam, group)])
		// Whichever came second was told to choose someone.
		expect([byPat.status, bySam.status].sort()).toEqual([204, 400])
		const { creatorId, members } = await read(alex, group)
		expect(members.map(({ id }) => id)).toContain(creatorId)
	})

	test("archives the group when its last member leaves", async () => {
		const pat = await newPlayer("Pat")
		const sam = await newPlayer("Sam")
		const group = await createGroup(pat)
		await invite(pat, group, sam.email).expect(201)
		await leave(pat, group).expect(204)
		expect(await received(sam)).toEqual([])
		await accept(sam, group).expect(404)
		const [row] = await db.select().from(groups)
		expect(row.archivedAt).toBeInstanceOf(Date)
	})

	test("frees the name of a closed group, and keeps it in the closed group's record", async () => {
		const pat = await newPlayer("Pat")
		for (let i = 0; i < 2; i++) await leave(pat, await createGroup(pat)).expect(204)
		await createGroup(pat)
		await call(pat, "post", "/groups", { name: "tuesday crew" }).expect(409)
		const names = (await db.select().from(groups)).map(({ name }) => name)
		expect(names).toEqual(["Tuesday Crew", "Tuesday Crew", "Tuesday Crew"])
	})
})

describe("the email queue", () => {
	const makeDue = () => db.update(emailOutbox).set({ nextAttemptAt: new Date(Date.now() - 1000) })
	const outbox = () => app.get(OutboxService)

	async function inviteSam() {
		const pat = await newPlayer("Pat")
		await invite(pat, await createGroup(pat), "sam@example.com").expect(201)
	}

	test("tries again after a failure, then sends once", async () => {
		sendMail.mockRejectedValueOnce(new Error("The mail server is down"))
		await inviteSam()
		await outbox().deliver()
		expect(sendMail).toHaveBeenCalledOnce()
		const [waiting] = await db.select().from(emailOutbox)
		expect(waiting).toMatchObject({ attempts: 1, sentAt: null })
		expect(waiting.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + MINUTE)

		await outbox().deliver()
		expect(sendMail).toHaveBeenCalledOnce()
		await makeDue()
		await outbox().deliver()
		await outbox().deliver()
		expect(sendMail).toHaveBeenCalledTimes(2)
		const [sent] = await db.select().from(emailOutbox)
		expect(sent).toMatchObject({ nextAttemptAt: null, sentAt: expect.any(Date) as Date })
	})

	test("gives up in the end", async () => {
		sendMail.mockRejectedValue(new Error("No such address"))
		await inviteSam()
		for (let i = 0; i < 12; i++) {
			await outbox().deliver()
			const [row] = await db.select().from(emailOutbox)
			if (row.nextAttemptAt) await makeDue()
		}
		const [row] = await db.select().from(emailOutbox)
		expect(row).toMatchObject({ attempts: 12, nextAttemptAt: null, sentAt: null })
	})

	test("sends each email once when two servers share the queue", async () => {
		const queue = app.get(DatabaseService)
		const other = new OutboxService(queue, { send: sendMail } as never)
		await db.transaction(async (tx) => {
			for (let i = 0; i < 25; i++) {
				await outbox().add(tx, { to: `player${i}@example.com`, subject: "Hi", text: "Hi" })
			}
		})
		await Promise.all([outbox().deliver(), other.deliver()])
		const recipients = sendMail.mock.calls.map(([{ to }]) => to)
		expect(recipients).toHaveLength(25)
		expect(new Set(recipients).size).toBe(25)
	})
})
