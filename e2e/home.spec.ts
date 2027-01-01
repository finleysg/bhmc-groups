import { expect, test } from "@playwright/test"

test("the page loads and reaches the API and database", async ({ page }) => {
	const errors: string[] = []
	page.on("pageerror", (error) => errors.push(error.message))
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text())
	})

	await page.goto("/")

	await expect(page).toHaveTitle("BHMC Groups")
	await expect(page.getByText("You're not in a group yet")).toBeVisible()
	expect(errors).toEqual([])
})

test("the page says so when the groups can't be loaded", async ({ page }) => {
	await page.route("**/api/groups", (route) => route.fulfill({ status: 503, json: {} }))
	await page.goto("/")
	await expect(page.getByRole("alert")).toContainText("Something went wrong")
	await page.unroute("**/api/groups")
	await page.getByRole("button", { name: "Try again" }).click()
	await expect(page.getByLabel("Group name")).toBeVisible()
})

test("navigation is a sidebar on wide screens and a menu on phones", async ({ page, isMobile }) => {
	await page.goto("/")
	const home = page.getByRole("navigation").getByRole("link", { name: "Home" })
	if (isMobile) {
		await expect(home).toBeHidden()
		await page.getByRole("button", { name: "Open menu" }).click()
	}
	await expect(home).toBeVisible()
})

test("theme and text size survive a reload", async ({ page }) => {
	await page.goto("/")
	const html = page.locator("html")
	await expect(html).not.toHaveClass(/dark/)

	await page.getByRole("button", { name: "Toggle theme" }).click()
	await page.getByRole("button", { name: "Text size" }).click()
	await page.getByRole("menuitemradio", { name: "Largest" }).click()
	await page.reload()

	await expect(html).toHaveClass(/dark/)
	await expect(html).toHaveAttribute("data-text-size", "largest")
	// The largest text still fits the width of the screen.
	expect(await html.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
