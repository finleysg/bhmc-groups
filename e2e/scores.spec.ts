import { expect, type Page, test } from "@playwright/test"
import axe from "axe-core"

import { newEmail, newPlayer } from "./sign-in"

// Each test needs its own players.
test.use({ storageState: { cookies: [], origins: [] } })

/** Calls the API as the player who is signed in, for what other tests cover. */
function call<T>(page: Page, method: string, path: string, body?: object): Promise<T> {
	return page.evaluate(
		async ([method, path, body]) => {
			const response = await fetch(`/api${path}`, {
				method,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			})
			if (!response.ok) throw new Error(`${path}: ${await response.text()}`)
			return (await response.json()) as T
		},
		[method, path, body] as const,
	)
}

const pars = [4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const strokeIndexes = [7, 11, 17, 1, 5, 13, 15, 9, 3, 8, 2, 18, 12, 4, 14, 16, 6, 10]
const WHITE = { tee: "White", rating: "Men" }

interface Game {
	id: string
	rounds: [{ id: string }]
}

/** Pat and Sam are in a game and paired. The rating makes an index the same as its handicap. */
async function newRound(page: Page, sam: Page) {
	await newPlayer(page, "Pat Smith")
	const email = newEmail()
	const { id: groupId } = await call<{ id: string }>(page, "POST", "/groups", {
		name: `Crew ${email.slice(7, 43)}`,
	})
	await call(page, "POST", `/groups/${groupId}/invitations`, { email })
	await newPlayer(sam, "Sam Jones", email)
	await call(sam, "POST", `/invitations/${groupId}/accept`)
	const holes = pars.map((par, i) => ({ par, strokeIndex: strokeIndexes[i] }))
	const course = await call<{ id: string }>(page, "POST", "/courses", {
		groupId,
		name: "Pines",
		city: "Springfield",
		state: "MN",
		timeZone: "America/Chicago",
		tees: [{ name: "White", ratingSets: [{ name: "Men", courseRating: 72, slope: 113, holes }] }],
	})
	const game = await call<Game>(page, "POST", `/groups/${groupId}/games`, {
		courseId: course.id,
		startsAt: "2100-06-12T08:00",
		playerLimit: null,
		signupDeadline: null,
		referenceTee: WHITE,
		teamSize: 1,
	})
	const gamePath = `/groups/${groupId}/games/${game.id}`
	const roundPath = `${gamePath}/rounds/${game.rounds[0].id}`
	const ids = []
	for (const [player, handicapIndex] of [
		[page, 14],
		[sam, -2],
	] as const) {
		const { id } = await call<{ id: string }>(player, "GET", "/profile")
		ids.push(id)
		const answer = { status: "in", tee: WHITE, handicapIndex, notes: "" }
		await call(player, "PUT", `${roundPath}/entries/${id}`, answer)
	}
	await call(page, "PUT", `${roundPath}/pairings`, {
		pairings: [{ id: null, time: "08:00", slots: [...ids, null, null] }],
		version: 1,
	})
	return { gamePath, scoresPath: `${roundPath}/scores` }
}

/** Every text on the page that is less than 7:1, whatever its size. */
async function lowContrast(page: Page): Promise<string[]> {
	await page.evaluate(axe.source)
	return page.evaluate(async () => {
		// A button that is still changing color has neither its old contrast nor its new one.
		await Promise.all(document.getAnimations().map(({ finished }) => finished))
		const { axe } = window as unknown as { axe: typeof import("axe-core") }
		const contrastRatio = { normal: { expected: 7 }, large: { expected: 7 } }
		axe.configure({
			checks: [{ id: "color-contrast-enhanced", options: { contrastRatio } }],
		})
		const { violations, passes } = await axe.run(".sunlight", {
			runOnly: ["color-contrast-enhanced"],
		})
		if (passes.length === 0) return ["Nothing was checked"]
		return violations.flatMap(({ nodes }) => nodes.map((node) => node.failureSummary ?? node.html))
	})
}

const key = (page: Page, name: string) =>
	page.getByRole("group", { name: /^Score for/ }).getByRole("button", { name, exact: true })
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name })

test("a full round is scored by one player and followed by another", async ({ page, browser }) => {
	test.slow()
	const sam = await (await browser.newContext()).newPage()
	const { gamePath } = await newRound(page, sam)
	// As in packages/scoring/test/totals.test.ts.
	const pat = [5, 6, 3, 6, 5, 4, 4, 5, 5, 5, 6, 4, 5, 5, 4, 3, 7, 6]
	const other = [4, 4, 3, 4, 4, 3, 3, 5, 4, 4, 5, 2, 4, 4, 4, 3, 4, 5]

	await sam.goto(gamePath)
	await sam.getByRole("link", { name: "Leaderboard" }).click()
	await expect(row(sam, "Sam Jones")).toContainText("Not started")
	await page.goto(gamePath)
	await page.getByRole("link", { name: "Enter scores" }).click()

	for (const [i, strokes] of pat.entries()) {
		await expect(page.getByRole("heading", { name: `Hole ${i + 1}`, exact: true })).toBeVisible()
		// Each score moves on to the next player.
		await expect(page.getByRole("group", { name: "Score for Pat Smith" })).toBeVisible()
		await key(page, `${strokes}`).click()
		await expect(page.getByRole("group", { name: "Score for Sam Jones" })).toBeVisible()
		await key(page, `${other[i]}`).click()
		await expect(page.getByText(`${i + 1} of 18 holes done`)).toBeVisible()
		if (i === 0) {
			// Without reloading, and within the plan's five seconds.
			await expect(row(sam, "Pat Smith")).toContainText("Thru 1", { timeout: 5_000 })
		}
		if (i < 17) await page.getByRole("button", { name: `Go to hole ${i + 2}` }).click()
	}
	await expect(page.getByText("Saving…")).toHaveCount(0)
	await page.getByRole("button", { name: "See the leaderboard" }).click()

	for (const viewer of [page, sam]) {
		await expect(viewer.getByRole("row")).toHaveText([
			/Player/,
			/^1Sam Jones.*Finished-1$/,
			/^2Pat Smith.*Finished\+2$/,
		])
		await viewer.getByRole("button", { name: "Gross" }).click()
		await expect(row(viewer, "Sam Jones")).toHaveText(/-3$/)
		await expect(row(viewer, "Pat Smith")).toHaveText(/\+16$/)
		await viewer.getByRole("button", { name: "Points" }).click()
		await expect(row(viewer, "Sam Jones")).toHaveText(/37$/)
		await expect(row(viewer, "Pat Smith")).toHaveText(/34$/)
	}
	await sam.context().close()
})

test("pickups, high scores, and corrections", async ({ page, browser }) => {
	const sam = await (await browser.newContext()).newPage()
	const { scoresPath } = await newRound(page, sam)
	await page.goto(scoresPath)
	const patsScore = page.getByRole("button", { name: /^Pat Smith/ })
	await expect(patsScore).toContainText("●")
	await key(page, "Show 10 and up").click()
	await key(page, "12").click()
	await expect(patsScore).toContainText("12")
	await key(page, "Picked up").click()
	await page.getByRole("button", { name: "Leaderboard" }).click()
	await expect(row(page, "Sam Jones")).toContainText("Thru 1 · Picked up a hole")

	// Goes back to the same place, and corrects Sam's pickup.
	await page.getByRole("button", { name: "Scores", exact: true }).click()
	await page.getByRole("button", { name: /^Sam Jones.*Picked up/ }).click()
	await key(page, "Clear").click()
	await expect(page.getByRole("button", { name: /^Sam Jones.*No score/ })).toBeVisible()
	await expect(page.getByText("0 of 18 holes done")).toBeVisible()
	await key(page, "4").click()
	await page.reload()
	// Opens at the first hole that isn't done.
	await expect(page.getByRole("heading", { name: "Hole 2", exact: true })).toBeVisible()
	await page.getByRole("button", { name: "Hole 1, done" }).click()
	await expect(page.getByRole("button", { name: /^Sam Jones.*4$/ })).toBeVisible()
	await sam.context().close()
})

test("a score that isn't saved says so, and nobody's score is replaced unseen", async ({
	page,
	browser,
}) => {
	const sam = await (await browser.newContext()).newPage()
	const { scoresPath } = await newRound(page, sam)
	await page.goto(scoresPath)
	await sam.goto(scoresPath)
	await expect(key(sam, "6")).toBeVisible()

	// The server gets the score, but its answer is lost.
	await page.route("**/scores", async (route) => {
		if (route.request().method() === "POST") await route.fetch()
		await route.abort()
	})
	await key(page, "5").click()
	const failed = page.getByRole("alert").filter({ hasText: "Not saved: Pat Smith, 5 on hole 1" })
	await expect(failed).toBeVisible()
	await expect(page.getByText("Not updating.")).toBeVisible()
	await page.unroute("**/scores")
	await failed.getByRole("button", { name: "Try again" }).click()
	await expect(page.getByRole("alert")).toHaveCount(0)
	await expect(page.getByRole("button", { name: /^Pat Smith.*5$/ })).toBeVisible()

	// Sam's page hasn't heard about Pat's 7 when Sam enters a 6.
	await expect(sam.getByRole("button", { name: /^Pat Smith.*5$/ })).toBeVisible()
	await sam.route("**/scores", (route) =>
		route.request().method() === "GET" ? route.abort() : route.continue(),
	)
	await page.getByRole("button", { name: /^Pat Smith/ }).click()
	await key(page, "7").click()
	await expect(page.getByRole("button", { name: /^Pat Smith.*7$/ })).toBeVisible()
	await expect(page.getByText("Saving…")).toHaveCount(0)
	await expect(sam.getByText("Not updating.")).toBeVisible()
	await sam.unroute("**/scores")
	await sam.getByRole("button", { name: /^Pat Smith/ }).click()
	await key(sam, "6").click()
	await expect(sam.getByText("Someone else changed that score first.")).toBeVisible()
	await expect(sam.getByRole("button", { name: /^Pat Smith.*7$/ })).toBeVisible()
	await sam.context().close()
})

for (const theme of ["light", "dark"]) {
	test(`scoring is readable in sunlight with the ${theme} theme`, async ({
		page,
		browser,
	}, testInfo) => {
		const sam = await (await browser.newContext()).newPage()
		const { scoresPath } = await newRound(page, sam)
		await page.evaluate((theme) => localStorage.setItem("theme", theme), theme)
		await page.goto(scoresPath)
		await key(page, "5").click()
		await key(page, "3").click()
		await expect(page.getByText("Saving…")).toHaveCount(0)
		expect(await lowContrast(page)).toEqual([])
		await page.screenshot({ path: testInfo.outputPath("scores.png"), fullPage: true })
		await page.route("**/scores", (route) => route.abort())
		await page.getByRole("button", { name: "Go to hole 2" }).click()
		await key(page, "5").click()
		await expect(page.getByText("Not saved: Pat Smith")).toBeVisible()
		expect(await lowContrast(page)).toEqual([])
		await page.getByRole("button", { name: "Leaderboard" }).click()
		expect(await lowContrast(page)).toEqual([])
		await page.screenshot({ path: testInfo.outputPath("leaderboard.png"), fullPage: true })
		await sam.context().close()
	})
}
