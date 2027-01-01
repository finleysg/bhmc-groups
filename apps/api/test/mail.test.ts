import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { MailService } from "../src/mail/mail.service.js"

// Stands in for Mailgun. Nothing here sends real email.
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const email = {
	to: "pat@example.com",
	subject: "Jo & Sam's crew: 100%",
	text: "Line one\n\nLine two",
}

beforeEach(() => {
	fetchMock.mockReset().mockResolvedValue(Response.json({ id: "1", message: "Queued" }))
	vi.stubGlobal("fetch", fetchMock)
	vi.stubEnv("MAIL_FROM", "no-reply@bhmc.test")
	vi.stubEnv("MAILGUN_API_KEY", "key-secret")
	vi.stubEnv("MAILGUN_SENDER_DOMAIN", "bhmc.test")
	vi.stubEnv("MAILPIT_URL", "")
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.unstubAllEnvs()
})

describe("Mailgun", () => {
	test("gets the email as a form, with the API key", async () => {
		await new MailService().send(email)
		expect(fetchMock).toHaveBeenCalledOnce()
		const [url, { method, headers, body }] = fetchMock.mock.lastCall!
		expect([method, url]).toEqual(["POST", "https://api.mailgun.net/v3/bhmc.test/messages"])
		expect(headers).toEqual({ Authorization: `Basic ${btoa("api:key-secret")}` })
		expect(Object.fromEntries(body as FormData)).toEqual({ from: "no-reply@bhmc.test", ...email })
	})

	test.each([400, 401, 429, 500])("fails on status %i, without the address", async (status) => {
		fetchMock.mockResolvedValue(Response.json({ message: `Bad: ${email.to}` }, { status }))
		const error = await new MailService().send(email).catch((error: unknown) => error)
		expect(error).toMatchObject({ code: `HTTP ${status}` })
		expect(String(error)).not.toContain(email.to)
	})

	test("fails when it can't be reached", async () => {
		fetchMock.mockRejectedValue(new DOMException("Too slow", "TimeoutError"))
		await expect(new MailService().send(email)).rejects.toMatchObject({ code: "TimeoutError" })
	})

	test.each(["MAIL_FROM", "MAILGUN_API_KEY", "MAILGUN_SENDER_DOMAIN"])(
		"needs %s, so a missing setting stops the server from starting",
		(name) => {
			vi.stubEnv(name, "")
			expect(() => new MailService()).toThrow(`Set ${name}`)
		},
	)
})

test("Mailpit gets the email instead when its address is set", async () => {
	vi.stubEnv("MAILPIT_URL", "http://mail.test")
	vi.stubEnv("MAILGUN_API_KEY", "")
	await new MailService().send(email)
	const [url, { body }] = fetchMock.mock.lastCall!
	expect(url).toBe("http://mail.test/api/v1/send")
	expect(JSON.parse(body as string)).toEqual({
		From: { Email: "no-reply@bhmc.test" },
		To: [{ Email: email.to }],
		Subject: email.subject,
		Text: email.text,
	})
})
