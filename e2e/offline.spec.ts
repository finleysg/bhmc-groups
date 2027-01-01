import { expect, test } from "@playwright/test"

// Needs no account, and the service worker that the other tests turn off.
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "allow" })

test("a round entered without a connection is still there after reopening", async ({
	page,
	context,
}) => {
	await page.goto("/")
	await page.getByRole("link", { name: "Try offline scoring" }).click()
	await expect(page.getByText("Ready to use offline")).toBeVisible()

	await context.setOffline(true)
	const round = [4, 5, 3, 4, 10, "X", 4, 3, 5, 4, 4, 3, 6, 4, 5, 3, 4, 2]
	for (const [index, value] of round.entries()) {
		await expect(
			page.getByRole("heading", { name: `Hole ${index + 1}`, exact: true }),
		).toBeVisible()
		await page.getByRole("button", { name: String(value), exact: true }).click()
	}
	await expect(page.getByRole("status")).toContainText("18 of 18 holes saved on this device")
	await page.close()

	// The home screen app always opens this page, so it must lead back to the scores.
	const reopened = await context.newPage()
	await reopened.goto("/")
	await expect(reopened.getByRole("alert")).toContainText("We couldn't reach the server")
	await reopened.getByRole("link", { name: "Try offline scoring" }).click()
	await expect(reopened.getByRole("status")).toContainText("18 of 18 holes")
	for (const [index, value] of round.entries()) {
		await expect(
			reopened.getByRole("button", { name: `Hole ${index + 1}, ${value}`, exact: true }),
		).toBeVisible()
	}

	await reopened.getByRole("button", { name: "Hole 6, X" }).click()
	await reopened.getByRole("button", { name: "Clear" }).click()
	await expect(reopened.getByRole("status")).toContainText("17 of 18 holes")
	await reopened.reload()
	await expect(reopened.getByRole("status")).toContainText("17 of 18 holes")
	await expect(reopened.getByRole("heading", { name: "Hole 6", exact: true })).toBeVisible()
})

test("a score the browser refuses to store isn't shown as saved", async ({ page }) => {
	await page.goto("/trial")
	await expect(page.getByRole("status")).toContainText("0 of 18 holes")
	await page.evaluate(() => {
		IDBObjectStore.prototype.put = () => {
			throw new DOMException("Full", "QuotaExceededError")
		}
	})
	await page.getByRole("button", { name: "4", exact: true }).click()
	await expect(page.getByRole("alert")).toContainText("wasn't saved")
	await expect(page.getByRole("status")).toContainText("0 of 18 holes")
	await expect(page.getByRole("heading", { name: "Hole 1", exact: true })).toBeVisible()
})
