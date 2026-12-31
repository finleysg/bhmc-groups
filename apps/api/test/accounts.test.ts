import type { INestApplication } from "@nestjs/common"
import { eq } from "drizzle-orm"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

import { DatabaseService } from "../src/database/database.service.js"
import { migrateDatabase } from "../src/database/migrate.js"
import { authChallenges, sessions, users } from "../src/database/schema.js"
import type { Email } from "../src/mail/mail.service.js"
import { createDatabase, startApp } from "./support.js"

const sendMail = vi.fn<(email: Email) => Promise<void>>()
let app: INestApplication<App>
let db: DatabaseService["db"]

beforeAll(async () => {
	const url = await createDatabase("groups_accounts_test")
	await migrateDatabase(url)
	app = await startApp(url, sendMail)
	db = app.get(DatabaseService).db
})

afterAll(async () => {
	await app?.close()
})

beforeEach(async () => {
	sendMail.mockReset().mockResolvedValue()
	await db.delete(sessions)
	await db.delete(authChallenges)
	await db.delete(users)
})

/** Sends a request as the website does, from its own origin. */
function call(method: "get" | "post" | "put" | "delete", path: string, cookie = "") {
	return request(app.getHttpServer())
		[method](path)
		.set({ Host: "groups.test", Origin: "https://groups.test", Cookie: cookie })
}

const requestCode = (email: string) => call("post", "/auth/code").send({ email })
const submitCode = (email: string, code: string) =>
	call("post", "/auth/session").send({ email, code })

function lastCode(): string {
	const code = sendMail.mock.lastCall?.[0].text.match(/\d{6}/)?.[0]
	if (!code) throw new Error("No code was emailed")
	return code
}

const wrong = (code: string) => (code === "000000" ? "111111" : "000000")

const errorMessage = (response: request.Response) => (response.body as { message: string }).message

/** Makes every code sent so far look older. */
async function age(milliseconds: number) {
	for (const { id, createdAt, expiresAt } of await db.select().from(authChallenges)) {
		await db
			.update(authChallenges)
			.set({
				createdAt: new Date(createdAt.getTime() - milliseconds),
				expiresAt: new Date(expiresAt.getTime() - milliseconds),
			})
			.where(eq(authChallenges.id, id))
	}
}

const MINUTE = 60_000

function cookieFrom(response: request.Response): string {
	return response.get("Set-Cookie")![0].split(";")[0]
}

async function signIn(email: string): Promise<string> {
	await requestCode(email).expect(204)
	return cookieFrom(await submitCode(email, lastCode()).expect(200))
}

describe("signing in", () => {
	test("creates an account the first time and finds it the next time", async () => {
		await requestCode(" Pat@Example.com ").expect(204)
		expect(sendMail.mock.lastCall![0].to).toBe("pat@example.com")
		const first = await submitCode("pat@example.com", lastCode()).expect(200)
		expect(first.body).toEqual({
			id: expect.any(String) as string,
			email: "pat@example.com",
			name: null,
			phone: null,
			handicapIndex: null,
			shareEmail: false,
			sharePhone: false,
		})

		await age(MINUTE)
		await requestCode("PAT@example.com").expect(204)
		const second = await submitCode("PAT@example.com", lastCode()).expect(200)
		expect(second.body).toEqual(first.body)
	})

	test("puts the session in a cookie that scripts and other sites can't use", async () => {
		await requestCode("pat@example.com")
		const response = await submitCode("pat@example.com", lastCode())
		const cookie = response.get("Set-Cookie")![0]
		expect(cookie).toMatch(/^__Host-session=/)
		for (const attribute of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) {
			expect(cookie).toContain(attribute)
		}
		expect(cookie).not.toContain("Domain")
	})

	test("stores neither the code nor the session token", async () => {
		await requestCode("pat@example.com")
		const code = lastCode()
		const token = cookieFrom(await submitCode("pat@example.com", code)).split("=")[1]
		const stored = JSON.stringify([
			(await db.select().from(authChallenges)).map((row) => row.codeDigest),
			await db.select().from(sessions),
		])
		expect(stored).not.toContain(`"${code}"`)
		expect(stored).not.toContain(token)
	})

	test("refuses an expired code", async () => {
		await requestCode("pat@example.com")
		await age(10 * MINUTE)
		const response = await submitCode("pat@example.com", lastCode()).expect(400)
		expect(errorMessage(response)).toContain("expired")
	})

	test("refuses a code that was already used", async () => {
		await signIn("pat@example.com")
		await submitCode("pat@example.com", lastCode()).expect(400)
	})

	test("lets only one of several simultaneous uses of a code through", async () => {
		await requestCode("pat@example.com")
		const code = lastCode()
		const responses = await Promise.all(
			Array.from({ length: 4 }, () => submitCode("pat@example.com", code)),
		)
		expect(responses.map(({ status }) => status).sort()).toEqual([200, 400, 400, 400])
	})

	test("refuses the right code after five wrong ones, even sent together", async () => {
		await requestCode("pat@example.com")
		const code = lastCode()
		await Promise.all(
			Array.from({ length: 5 }, () => submitCode("pat@example.com", wrong(code)).expect(400)),
		)
		const response = await submitCode("pat@example.com", code).expect(400)
		expect(errorMessage(response)).toContain("Too many")
	})

	test("accepts the right code after four wrong ones", async () => {
		await requestCode("pat@example.com")
		const code = lastCode()
		for (let i = 0; i < 4; i++) await submitCode("pat@example.com", wrong(code)).expect(400)
		await submitCode("pat@example.com", code).expect(200)
	})

	test("accepts only the newest code, and only for its own address", async () => {
		await requestCode("pat@example.com")
		const older = lastCode()
		await age(MINUTE)
		await requestCode("pat@example.com").expect(204)
		const newer = lastCode()
		await submitCode("sam@example.com", newer).expect(400)
		if (older !== newer) await submitCode("pat@example.com", older).expect(400)
		await submitCode("pat@example.com", newer).expect(200)
	})

	test("limits how often codes are sent to one address", async () => {
		await requestCode("pat@example.com").expect(204)
		await requestCode("pat@example.com").expect(429)
		for (let i = 0; i < 4; i++) {
			await age(MINUTE)
			await requestCode("pat@example.com").expect(204)
		}
		await age(MINUTE)
		await requestCode("pat@example.com").expect(429)
		await requestCode("sam@example.com").expect(204)
		await age(60 * MINUTE)
		await requestCode("pat@example.com").expect(204)
	})

	test("limits how many codes one network can ask for", async () => {
		await requestCode("pat@example.com").expect(204)
		const [row] = await db.select().from(authChallenges)
		await db.insert(authChallenges).values(
			Array.from({ length: 59 }, (_, i) => ({
				...row,
				id: `filler-${i}`,
				email: `player${i}@example.com`,
			})),
		)
		await requestCode("sam@example.com").expect(429)
	})

	test("lets a player try again at once when the email can't be sent", async () => {
		sendMail.mockRejectedValueOnce(new Error("The mail server is down"))
		await requestCode("pat@example.com").expect(503)
		await requestCode("pat@example.com").expect(204)
	})

	test("refuses addresses that aren't valid or that MySQL would confuse with another", async () => {
		for (const email of ["", "pat", "pat@example", "pát@example.com", "pat@exámple.com", null]) {
			await requestCode(email as string).expect(400)
		}
		expect(sendMail).not.toHaveBeenCalled()
	})
})

describe("sessions", () => {
	test("are needed to read or change a profile", async () => {
		await call("get", "/profile").expect(401)
		await call("get", "/profile", "__Host-session=made-up").expect(401)
		await call("put", "/profile").expect(401)
		await call("post", "/profile/email/code").expect(401)
		await call("put", "/profile/email").expect(401)
	})

	test("end on the server when a player signs out, on that device only", async () => {
		const phone = await signIn("pat@example.com")
		await age(MINUTE)
		const laptop = await signIn("pat@example.com")
		const response = await call("delete", "/auth/session", phone).expect(204)
		expect(response.get("Set-Cookie")![0]).toMatch(/^__Host-session=;.*Expires=Thu, 01 Jan 1970/)
		await call("get", "/profile", phone).expect(401)
		await call("get", "/profile", laptop).expect(200)
	})

	test("last a year from the last visit", async () => {
		const cookie = await signIn("pat@example.com")
		const unchanged = await call("get", "/profile", cookie).expect(200)
		expect(unchanged.get("Set-Cookie")).toBeUndefined()

		await db.update(sessions).set({ expiresAt: new Date(Date.now() + MINUTE) })
		const extended = await call("get", "/profile", cookie).expect(200)
		expect(cookieFrom(extended)).toBe(cookie)
		const [{ expiresAt }] = await db.select().from(sessions)
		expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 364 * 24 * 60 * MINUTE)

		await db.update(sessions).set({ expiresAt: new Date() })
		await call("get", "/profile", cookie).expect(401)
	})

	test("can't be used for changes from another site, including other bhmc.org sites", async () => {
		const cookie = await signIn("pat@example.com")
		const signOut = () => call("delete", "/auth/session", cookie)
		await signOut().set("Origin", "https://bhmc.org").expect(403)
		await signOut().set("Origin", "null").expect(403)
		await signOut().unset("Origin").expect(403)
		await signOut().expect(204)
	})
})

describe("the profile", () => {
	const profile = {
		name: "Pat Smith",
		phone: "6125550123",
		handicapIndex: 12.3,
		shareEmail: true,
		sharePhone: false,
	}

	test("saves changes to the player's own profile only", async () => {
		const pat = await signIn("pat@example.com")
		const sam = await signIn("sam@example.com")
		const response = await call("put", "/profile", pat)
			.send({ ...profile, name: " Pat Smith ", id: "x", email: "sam@example.com" })
			.expect(200)
		expect(response.body).toMatchObject({ ...profile, email: "pat@example.com" })
		await call("get", "/profile", pat).expect(200, response.body as object)
		const other = await call("get", "/profile", sam)
		expect(other.body).toMatchObject({ email: "sam@example.com", name: null, phone: null })
	})

	test("accepts plus handicaps, and clears what is optional", async () => {
		const cookie = await signIn("pat@example.com")
		await call("put", "/profile", cookie).send(profile).expect(200)
		for (const change of [{ handicapIndex: -2.4 }, { handicapIndex: null, phone: null }]) {
			const response = await call("put", "/profile", cookie).send({ ...profile, ...change })
			expect(response.body).toMatchObject(change)
		}
	})

	test.each([
		{ name: "  " },
		{ name: "x".repeat(101) },
		{ name: undefined },
		{ phone: "612-555-0123" },
		{ phone: undefined },
		{ handicapIndex: 54.1 },
		{ handicapIndex: -10.1 },
		{ handicapIndex: 12.34 },
		{ handicapIndex: "12.3" },
		{ shareEmail: null },
	])("refuses %j", async (change) => {
		const cookie = await signIn("pat@example.com")
		const response = await call("put", "/profile", cookie)
			.send({ ...profile, ...change })
			.expect(400)
		expect(typeof errorMessage(response)).toBe("string")
	})
})

describe("changing the email address", () => {
	const askToChange = (cookie: string, email: string) =>
		call("post", "/profile/email/code", cookie).send({ email })
	const confirm = (cookie: string, email: string, code: string) =>
		call("put", "/profile/email", cookie).send({ email, code })

	test("keeps the account and signs in with the new address", async () => {
		const cookie = await signIn("pat@example.com")
		const before = await call("get", "/profile", cookie)
		await askToChange(cookie, "new@example.com").expect(204)
		expect(sendMail.mock.lastCall![0].to).toBe("new@example.com")
		const after = await confirm(cookie, "new@example.com", lastCode()).expect(200)
		expect(after.body).toEqual({ ...(before.body as object), email: "new@example.com" })

		await age(MINUTE)
		await requestCode("new@example.com")
		const response = await submitCode("new@example.com", lastCode()).expect(200)
		expect(response.body).toEqual(after.body)
	})

	test("needs a code sent to the new address for this player", async () => {
		const pat = await signIn("pat@example.com")
		const sam = await signIn("sam@example.com")
		await askToChange(pat, "new@example.com")
		const code = lastCode()
		await confirm(sam, "new@example.com", code).expect(400)
		await submitCode("new@example.com", code).expect(400)
		await confirm(pat, "new@example.com", wrong(code)).expect(400)
		await confirm(pat, "new@example.com", code).expect(200)
	})

	test("refuses an address that another account uses", async () => {
		await signIn("sam@example.com")
		const cookie = await signIn("pat@example.com")
		await age(MINUTE)
		await askToChange(cookie, "sam@example.com").expect(204)
		await confirm(cookie, "sam@example.com", lastCode()).expect(409)
	})
})
