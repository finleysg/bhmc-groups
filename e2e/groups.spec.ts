import { expect, type Page, test } from "@playwright/test"

import { emailsTo, newEmail, signIn } from "./sign-in"

// Each test needs its own players.
test.use({ storageState: { cookies: [], origins: [] } })

async function newPlayer(page: Page, name: string, email = newEmail()) {
	await page.goto("/")
	await signIn(page, email)
	await page.getByLabel("Name", { exact: true }).fill(name)
	await page.getByRole("button", { name: "Save" }).click()
	await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible()
}

test("a player creates a group, invites another, and hands it over", async ({ page, browser }) => {
	page.on("dialog", (dialog) => void dialog.accept())
	const groupName = `Crew ${newEmail().slice(7, 43)}`
	const samEmail = newEmail()

	await newPlayer(page, "Pat Smith")
	await expect(page.getByText("You're not in a group yet")).toBeVisible()
	await page.getByRole("button", { name: "Create group" }).click()
	await expect(page.getByRole("alert")).toContainText("Enter a name for the group")
	await page.getByLabel("Group name").fill(groupName)
	await page.getByRole("button", { name: "Create group" }).click()
	await expect(page.getByRole("heading", { name: groupName })).toBeVisible()

	await page.getByLabel("Email").fill(samEmail)
	await page.getByRole("button", { name: "Send invitation" }).click()
	await expect(page.getByRole("status")).toContainText("We're emailing an invitation")
	await expect(
		page.getByRole("button", { name: `Cancel the invitation to ${samEmail}` }),
	).toBeVisible()
	await expect.poll(() => emailsTo(samEmail)).toEqual([`Pat Smith invited you to ${groupName}`])

	const samContext = await browser.newContext()
	const sam = await samContext.newPage()
	sam.on("dialog", (dialog) => void dialog.accept())
	await newPlayer(sam, "Sam Jones", samEmail)
	await expect(sam.getByText("Pat Smith invited you.")).toBeVisible()
	await sam.getByRole("button", { name: "Join" }).click()
	await expect(sam.getByText("Sam Jones (you)")).toBeVisible()
	// Neither shares an address, and only the creator can remove someone.
	await expect(sam.getByText("@example.com")).toHaveCount(0)
	await expect(sam.getByRole("button", { name: "Remove" })).toHaveCount(0)

	await page.reload()
	await expect(page.getByRole("button", { name: "Remove Sam Jones" })).toBeVisible()
	await expect(page.getByText(samEmail)).toHaveCount(0)
	await page.getByLabel("Who takes over?").selectOption("Sam Jones")
	await page.getByRole("button", { name: "Leave group" }).click()
	await expect(page.getByText("You're not in a group yet")).toBeVisible()
	await page.goBack()
	await expect(page.getByRole("alert")).toContainText("You're not in that group")

	await sam.reload()
	await expect(sam.getByText("Runs the group")).toBeVisible()
	await expect(sam.getByText("Pat Smith")).toHaveCount(0)
	await expect(sam.getByText("You're the only member")).toBeVisible()
	await samContext.close()
})

test("a player declines an invitation", async ({ page, browser }) => {
	const samEmail = newEmail()
	await newPlayer(page, "Pat Smith")
	await page.getByLabel("Group name").fill(`Crew ${newEmail().slice(7, 43)}`)
	await page.getByRole("button", { name: "Create group" }).click()
	await page.getByLabel("Email").fill(samEmail)
	await page.getByRole("button", { name: "Send invitation" }).click()
	await expect.poll(async () => (await emailsTo(samEmail)).length).toBe(1)

	const samContext = await browser.newContext()
	const sam = await samContext.newPage()
	await newPlayer(sam, "Sam Jones", samEmail)
	await sam.getByRole("button", { name: "Decline" }).click()
	await expect(sam.getByText("You're not in a group yet")).toBeVisible()
	await sam.reload()
	await expect(sam.getByText("You're not in a group yet")).toBeVisible()
	await samContext.close()
})
