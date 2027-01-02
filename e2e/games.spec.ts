import { type Browser, expect, type Page, test } from "@playwright/test"

import { newEmail, newPlayer } from "./sign-in"

// Each test needs its own players. Their own time zone is different from the course's.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "America/New_York" })

const unique = (name: string) => `${name} ${newEmail().slice(7, 43)}`

/** Calls the API as the player who is signed in, for what other tests cover. */
function post<T>(page: Page, path: string, body?: object): Promise<T> {
	return page.evaluate(
		async ([path, body]) => {
			const response = await fetch(`/api${path}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			})
			return (await response.json()) as T
		},
		[path, body] as const,
	)
}

const holes = Array.from({ length: 18 }, (_, i) => ({ par: 4, strokeIndex: i + 1 }))
const tee = (name: string) => ({
	name,
	ratingSets: [{ name: "Men", courseRating: 71.3, slope: 130, holes }],
})

test("players sign up for a game, and the waitlist moves up", async ({ page, browser }) => {
	page.on("dialog", (dialog) => void dialog.accept())
	await newPlayer(page, "Pat Smith")
	const group = await post<{ id: string }>(page, "/groups", { name: unique("Crew") })
	const courseName = unique("Pines")

	// Needs a course, so set one up. Others may already exist from other tests.
	await post(page, "/courses", {
		groupId: group.id,
		name: courseName,
		city: "Springfield",
		state: "MN",
		timeZone: "America/Chicago",
		tees: [tee("White"), tee("Blue")],
	})
	const join = async (browser: Browser, name: string) => {
		const email = newEmail()
		await post(page, `/groups/${group.id}/invitations`, { email })
		const player = await (await browser.newContext()).newPage()
		await newPlayer(player, name, email)
		await player.getByRole("button", { name: "Join" }).click()
		await expect(player.getByText("No games coming up.")).toBeVisible()
		return player
	}
	const sam = await join(browser, "Sam Jones")
	const alex = await join(browser, "Alex Lee")

	await page.goto(`/groups/${group.id}`)
	await page.getByRole("link", { name: "Create a game" }).click()
	await page.getByRole("button", { name: "Create game" }).click()
	await expect(page.getByRole("alert")).toHaveText([
		"Choose a course.",
		"Choose the date and first tee time.",
	])
	const course = page.getByLabel("Course", { exact: true })
	await course.selectOption({
		label: (await course.getByRole("option").filter({ hasText: courseName }).textContent())!,
	})
	await page.getByLabel("Reference tee").selectOption("White (Men)")
	await page.getByLabel("Date and first tee time").fill("2100-06-12T08:00")
	await page.getByLabel("Player limit").fill("2")
	await page.getByRole("button", { name: "Create game" }).click()
	const gameName = `${courseName}, Sat Jun 12`
	await expect(page.getByRole("heading", { name: gameName })).toBeVisible()
	// Where the course is, not where the player is.
	await expect(page.getByText("Sat, Jun 12, 2100, 8:00 AM")).toBeVisible()

	await page.getByRole("button", { name: "I'm in" }).click()
	await expect(page.getByRole("alert")).toHaveText("Choose a tee.")
	await page.getByLabel("Tee", { exact: true }).selectOption("White (Men)")
	await page.getByLabel("Handicap index for this game").fill("+1.2")
	await page.getByLabel("Notes").fill("Riding with Sam")
	await page.getByRole("button", { name: "I'm in" }).click()
	await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible()
	await expect(page.getByRole("region", { name: "In" })).toContainText("White (Men) · Index +1.2")

	for (const [player, button] of [
		[sam, "I'm in"],
		[alex, "Join the waitlist"],
	] as const) {
		await player.reload()
		await player.getByRole("link", { name: gameName }).click()
		await player.getByLabel("Tee", { exact: true }).selectOption("Blue (Men)")
		await player.getByRole("button", { name: button }).click()
	}
	await expect(alex.getByRole("heading", { name: "You're number 1 on the waitlist" })).toBeVisible()
	await expect(alex.getByText("Riding with Sam")).toBeVisible()
	await expect(alex.getByRole("link", { name: "Change setup" })).toHaveCount(0)
	await expect(alex.getByRole("button", { name: "Take Sam Jones out" })).toHaveCount(0)

	await sam.getByRole("button", { name: "I'm out" }).click()
	await expect(sam.getByRole("heading", { name: "You're out" })).toBeVisible()
	await alex.reload()
	await expect(alex.getByRole("heading", { name: "You're in" })).toBeVisible()

	// Pat changes Alex's tee, makes room, and puts Sam back.
	await page.reload()
	await page.getByRole("button", { name: "Change Alex Lee" }).click()
	const list = page.getByRole("region", { name: "In" })
	await list.getByLabel("Tee").selectOption("White (Men)")
	await list.getByRole("button", { name: "Save" }).click()
	await expect(list.getByText("White (Men) · No index")).toBeVisible()
	await page.getByRole("link", { name: "Change setup" }).click()
	await expect(page.getByLabel("Date and first tee time")).toHaveValue("2100-06-12T08:00")
	await page.getByLabel("Player limit").fill("")
	await page.getByRole("button", { name: "Save changes" }).click()
	await expect(page.getByText("2 in", { exact: true })).toBeVisible()
	await page.getByLabel("Player", { exact: true }).selectOption("Sam Jones")
	await page.locator("#added-tee").selectOption("Blue (Men)")
	await page.getByRole("button", { name: "Add Sam Jones" }).click()
	await expect(page.getByText("3 in", { exact: true })).toBeVisible()

	await page.getByRole("button", { name: "Take Alex Lee out" }).click()
	await expect(page.getByRole("region", { name: "Out" })).toContainText("Alex Lee")
	await page.getByLabel("New organizer").selectOption("Sam Jones")
	await page.getByRole("button", { name: "Make organizer" }).click()
	await expect(page.getByText("Organizer", { exact: true }).locator("+ dd")).toHaveText("Sam Jones")

	await sam.goto(`/groups/${group.id}`)
	await expect(sam.getByRole("link", { name: gameName })).toContainText("2 in · You're in")
	await page.goto(`/groups/${group.id}/games/new`)

	await sam.getByRole("link", { name: gameName }).click()
	sam.on("dialog", (dialog) => void dialog.accept())
	await sam.getByRole("button", { name: "Cancel game" }).click()
	await expect(sam.getByText("This game is cancelled.")).toBeVisible()
	await expect(sam.getByRole("button", { name: "Save changes" })).toHaveCount(0)
	await page.goto(`/groups/${group.id}`)
	await expect(page.getByRole("link", { name: gameName })).toContainText("Cancelled")
	await sam.getByRole("button", { name: "Reinstate" }).click()
	await expect(sam.getByRole("heading", { name: "You're in" })).toBeVisible()
	await sam.getByRole("button", { name: "Cancel game" }).click()
	await sam.getByRole("button", { name: "Delete for good" }).click()
	await expect(sam.getByText("No games coming up.")).toBeVisible()
	await sam.context().close()
	await alex.context().close()
})

test("the organizer makes pairings, and a player finds theirs from the home page", async ({
	page,
	browser,
	isMobile,
}) => {
	page.on("dialog", (dialog) => void dialog.accept())
	await newPlayer(page, "Pat Smith")
	const group = await post<{ id: string }>(page, "/groups", { name: unique("Crew") })
	const course = await post<{ id: string }>(page, "/courses", {
		groupId: group.id,
		name: unique("Pines"),
		city: "Springfield",
		state: "MN",
		timeZone: "America/Chicago",
		tees: [tee("White")],
	})
	const email = newEmail()
	await post(page, `/groups/${group.id}/invitations`, { email })
	const sam = await (
		await browser.newContext({ isMobile, viewport: page.viewportSize() })
	).newPage()
	await newPlayer(sam, "Sam Jones", email)
	await sam.getByRole("button", { name: "Join" }).click()
	await expect(sam.getByText("No games coming up.")).toBeVisible()

	await page.goto(`/groups/${group.id}/games/new`)
	await page.getByLabel("Course", { exact: true }).selectOption(course.id)
	await page.getByLabel("Reference tee").selectOption("White (Men)")
	await page.getByLabel("Date and first tee time").fill("2100-06-12T08:00")
	await page.getByLabel("Teams").selectOption("Teams of four")
	await page.getByRole("button", { name: "Create game" }).click()
	await expect(page.getByText("Of four")).toBeVisible()
	const gameUrl = page.url()
	for (const [player, index] of [
		[page, "4.1"],
		[sam, "12.3"],
	] as const) {
		await player.goto(gameUrl)
		await player.getByLabel("Tee", { exact: true }).selectOption("White (Men)")
		await player.getByLabel("Handicap index for this game").fill(index)
		await player.getByRole("button", { name: "I'm in" }).click()
		await expect(player.getByRole("heading", { name: "You're in" })).toBeVisible()
	}
	await sam.goto("/")
	await expect(sam.getByRole("region", { name: "Your games" })).toContainText(
		"First tee Sat, Jun 12, 2100, 8:00 AM",
	)

	await page.reload()
	await page.getByRole("link", { name: "Make pairings" }).click()
	await expect(page.getByRole("region", { name: "Not in a pairing" })).toContainText(
		"Sam Jones (12.3)",
	)
	await page.getByRole("button", { name: "ABCD" }).click()
	const first = page.getByRole("group", { name: "Pairing 1" })
	const second = page.getByRole("group", { name: "Pairing 2" })
	const chosen = (group: typeof first, label: string) =>
		group.getByLabel(label).locator("option:checked")
	await expect(chosen(first, "Player 1")).toHaveText("Pat Smith (4.1)")
	await expect(chosen(first, "Player 2")).toHaveText("Sam Jones (12.3)")

	// Swaps the two, then moves Sam to a pairing of their own.
	await first.getByLabel("Player 1").selectOption("Sam Jones (12.3)")
	await expect(chosen(first, "Player 2")).toHaveText("Pat Smith (4.1)")
	await page.getByRole("button", { name: "Add a pairing" }).click()
	await second.getByLabel("Tee time").fill("07:50")
	await second.getByLabel("Player 1").selectOption("Sam Jones (12.3)")
	await expect(chosen(first, "Player 1")).toHaveText("Empty")
	await page.getByRole("button", { name: "Save pairings" }).click()
	await expect(page.getByRole("alert")).toContainText("before the first tee time")
	await second.getByLabel("Tee time").fill("08:10")
	await page.getByRole("button", { name: "Save pairings" }).click()
	await expect(page.getByRole("heading", { name: "Your pairing" })).toBeVisible()
	await expect(page.getByText("Pat Smith (you)").first()).toBeVisible()

	await sam.reload()
	await sam.getByRole("link", { name: "You tee off at 8:10 AM" }).click()
	await expect(sam.getByRole("heading", { name: "Your pairing" })).toBeInViewport()
	await expect(sam.getByText("White (Men) · Index 12.3").first()).toBeInViewport()
	await page.getByRole("link", { name: "Change pairings" }).click()
	await expect(first).toBeVisible()
	await sam.goto("/")
	await expect(sam.getByText("You tee off at")).toBeVisible()
	await sam.context().close()
})
