import { expect, test } from "@playwright/test"

import { newEmail, signIn } from "./sign-in"

// Signs in once for the tests that aren't about signing in.
test("sign in", async ({ page }) => {
	await page.goto("/")
	await signIn(page, newEmail())
	await page.getByLabel("Name", { exact: true }).fill("Test Player")
	await page.getByRole("button", { name: "Save" }).click()
	await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible()
	await page.context().storageState({ path: "test-results/session.json" })
})
