import { expect, test } from "@playwright/test"

import { emailedCode, newEmail, openNavigation, signIn, useOwnNetwork } from "./sign-in"

// Starts signed out.
test.use({ storageState: { cookies: [], origins: [] } })

test("a player signs in, edits their profile, and signs out", async ({ page }) => {
	const email = newEmail()
	await page.goto("/profile")
	await expect(page.getByRole("navigation")).toHaveCount(0)
	await signIn(page, email)

	const name = page.getByLabel("Name", { exact: true })
	const index = page.getByLabel("Handicap index")
	const phone = page.getByLabel("Phone", { exact: true })
	const save = page.getByRole("button", { name: "Save" })

	await index.fill("55")
	await phone.fill("555-0123")
	await save.click()
	await expect(page.getByRole("alert")).toHaveText([
		"Enter your name.",
		"Enter an index between +10 and 54, such as 12.3.",
		"Enter a ten-digit phone number.",
	])

	await name.fill("Pat Smith")
	await index.fill("+2.4")
	await phone.fill("612.555.0123")
	await page.getByLabel("My phone number").click()
	await save.click()
	await expect(page.getByText("Saved")).toBeVisible()
	await page.getByLabel("My email address").click()
	await expect(page.getByText("Saved")).toBeHidden()

	await page.reload()
	await expect(name).toHaveValue("Pat Smith")
	await expect(index).toHaveValue("+2.4")
	await expect(phone).toHaveValue("(612) 555-0123")
	await expect(page.getByLabel("My phone number")).toBeChecked()
	await expect(page.getByLabel("My email address")).not.toBeChecked()

	await openNavigation(page)
	await page.getByRole("button", { name: "Sign out" }).click()
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
	await page.reload()
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
	expect(await page.context().cookies()).toEqual([])
})

test("the code step survives a reload and explains a wrong code", async ({ page }) => {
	const email = newEmail()
	await useOwnNetwork(page)
	await page.goto("/")
	await page.getByLabel("Email").fill(email)
	await page.getByRole("button", { name: "Email me a code" }).click()
	await expect(page.getByText(email)).toBeVisible()
	await page.reload()

	const code = await emailedCode(email)
	await page.getByLabel("Code").fill(code === "000000" ? "111111" : "000000")
	await page.getByRole("button", { name: "Sign in" }).click()
	await expect(page.getByRole("alert")).toContainText("That code isn't right")
	await page.getByRole("button", { name: "Send a new code" }).click()
	await expect(page.getByRole("alert")).toContainText("Wait a minute")

	// As it might be pasted.
	await page.getByLabel("Code").fill(`${code.slice(0, 3)} ${code.slice(3)} `)
	await page.getByRole("button", { name: "Sign in" }).click()
	await expect(page.getByText("Welcome! Add your name")).toBeVisible()
})

test("a player changes their email address", async ({ page }) => {
	await page.goto("/profile")
	await signIn(page, newEmail())
	await page.getByLabel("Name", { exact: true }).fill("Pat Smith")
	await page.getByRole("button", { name: "Save" }).click()

	const email = newEmail()
	await page.getByLabel("New email").fill(email)
	await page.getByRole("button", { name: "Email me a code" }).click()
	await expect(page.getByLabel("Code")).toBeVisible()
	await page.getByLabel("Code").fill(await emailedCode(email))
	await page.getByRole("button", { name: "Change email" }).click()
	await expect(page.getByText(`You sign in with ${email}.`)).toBeVisible()
})

test("a pending email change isn't shown to the next player on the same tab", async ({ page }) => {
	await page.goto("/profile")
	await signIn(page, newEmail())
	await page.getByLabel("Name", { exact: true }).fill("Pat Smith")
	await page.getByRole("button", { name: "Save" }).click()
	const pending = newEmail()
	await page.getByLabel("New email").fill(pending)
	await page.getByRole("button", { name: "Email me a code" }).click()
	await expect(page.getByText(pending)).toBeVisible()
	await openNavigation(page)
	await page.getByRole("button", { name: "Sign out" }).click()

	await signIn(page, newEmail())
	await page.getByLabel("Name", { exact: true }).fill("Sam Jones")
	await page.getByRole("button", { name: "Save" }).click()
	await expect(page.getByLabel("New email")).toBeVisible()
	await expect(page.getByText(pending)).toHaveCount(0)
})

test("the page says so when the server can't be reached", async ({ page }) => {
	await page.route("**/api/profile", (route) => route.abort())
	await page.goto("/")
	await expect(page.getByRole("alert")).toContainText("We couldn't reach the server")
	await page.unroute("**/api/profile")
	await page.getByRole("button", { name: "Try again" }).click()
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
})
