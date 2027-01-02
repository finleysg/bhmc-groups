import { randomInt, randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"

/** An address no other test or earlier run has used, so it has no account or limits yet. */
export const newEmail = () => `player-${randomUUID()}@example.com`

/**
 * The subjects of the email sent to an address, newest first. Read from Mailpit, which receives the
 * app's email (see docker-compose.yml).
 */
export async function emailsTo(email: string): Promise<string[]> {
	const query = new URLSearchParams({ query: `to:${email}` })
	const response = await fetch(`http://localhost:28025/api/v1/search?${query}`)
	const { messages } = (await response.json()) as { messages: { Subject: string }[] }
	return messages.map(({ Subject }) => Subject)
}

export async function emailedCode(email: string): Promise<string> {
	const code = (await emailsTo(email))[0]?.match(/^\d{6}/)?.[0]
	if (!code) throw new Error(`No code was emailed to ${email}`)
	return code
}

/** Gives a player an address that no other has, because sign-in codes are limited for each one. */
export async function useOwnNetwork(page: Page) {
	const address = `10.${[256, 256, 256].map((limit) => randomInt(limit)).join(".")}`
	await page.setExtraHTTPHeaders({ "X-Forwarded-For": address })
}

/** Signs in from the sign-in page, up to where a new player is asked for their name. */
export async function signIn(page: Page, email: string) {
	await useOwnNetwork(page)
	await page.getByLabel("Email", { exact: true }).fill(email)
	await page.getByRole("button", { name: "Email me a code" }).click()
	const code = page.getByLabel("Code")
	await expect(code).toBeFocused()
	await code.fill(await emailedCode(email))
	await page.getByRole("button", { name: "Sign in" }).click()
	await expect(page.getByText("Welcome! Add your name")).toBeVisible()
}

/** Signs up a player with a name, up to their home page. */
export async function newPlayer(page: Page, name: string, email = newEmail()) {
	await page.goto("/")
	await signIn(page, email)
	await page.getByLabel("Name", { exact: true }).fill(name)
	await page.getByRole("button", { name: "Save" }).click()
	await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible()
}

export async function openNavigation(page: Page) {
	const menu = page.getByRole("button", { name: "Open menu" })
	if (await menu.isVisible()) await menu.click()
}
