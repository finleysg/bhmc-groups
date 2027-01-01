import { expect, type Locator, type Page, test } from "@playwright/test"

import { newEmail, newPlayer, openNavigation } from "./sign-in"

// Each test needs its own players.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: "America/Chicago" })

const PARS = [4, 5, 3, 4, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const HANDICAPS = [7, 3, 17, 1, 11, 9, 15, 5, 13, 8, 2, 18, 4, 10, 12, 16, 6, 14]

const unique = (name: string) => `${name} ${newEmail().slice(7, 43)}`

async function createGroup(page: Page, name: string) {
	await page.getByLabel("Group name").fill(name)
	await page.getByRole("button", { name: "Create group" }).click()
	await expect(page.getByRole("heading", { name })).toBeVisible()
}

async function openCourses(page: Page) {
	await openNavigation(page)
	await page.getByRole("link", { name: "Courses" }).click()
	await expect(page.getByRole("heading", { name: "Courses" })).toBeVisible()
}

const hole = (rating: Locator, number: number) =>
	rating.getByRole("group", { name: `Hole ${number}`, exact: true })

test("a player adds a course, and another group copies it but can't change it", async ({
	page,
	browser,
}) => {
	const crew = unique("Crew")
	const courseName = unique("Pines")
	await newPlayer(page, "Pat Smith")
	await openCourses(page)
	await page.getByRole("link", { name: "Add a course" }).click()
	await page.getByRole("link", { name: "join or create one" }).click()
	await createGroup(page, crew)

	await openCourses(page)
	await page.getByRole("link", { name: "Add a course" }).click()
	await expect(page.getByLabel("Time zone")).toHaveValue("America/Chicago")
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("alert")).toHaveText([
		"Enter a name for the course.",
		"Enter a name.",
		"Enter a rating from 40 to 90, such as 71.3.",
		"Enter a slope from 55 to 155.",
		"Hole 1 needs a handicap from 1 to 18.",
	])

	await page.getByLabel("Course name").fill(courseName)
	await page.getByLabel("Tee name").fill("White")
	const men = page.getByRole("group", { name: "Men rating", exact: true })
	await men.getByLabel("Course rating").fill("70.1")
	await men.getByLabel("Slope").fill("128")
	for (const [i, par] of PARS.entries()) {
		// The radio button itself is hidden behind its label.
		if (par !== 4)
			await hole(men, i + 1)
				.getByText(String(par), { exact: true })
				.last()
				.click()
		await hole(men, i + 1)
			.getByLabel("Handicap")
			.fill(String(HANDICAPS[i]))
	}
	await expect(men.getByText("Holes: par 72 (36 out, 36 in)")).toBeVisible()
	await hole(men, 18).getByLabel("Handicap").fill("7")
	await expect(page.getByRole("alert")).toHaveText("Holes 1 and 18 both have handicap 7.")
	await hole(men, 18).getByLabel("Handicap").fill("14")

	// A second rating and a second tee start with the same holes.
	await page.getByRole("button", { name: "Add a rating" }).click()
	const women = page.getByRole("group", { name: "Women rating" })
	await women.getByLabel("Course rating").fill("75.4")
	await women.getByLabel("Slope").fill("135")
	await page.getByRole("button", { name: "Add another tee" }).click()
	const blue = page.getByRole("group", { name: "Tee 2" })
	await blue.getByLabel("Tee name").fill("Blue")
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("alert")).toHaveCount(4)
	const blueTee = page.getByRole("group", { name: "Blue" })
	for (const [name, rating] of [
		["Men", "72.3"],
		["Women", "77.9"],
	]) {
		const set = blueTee.getByRole("group", { name: `${name} rating`, exact: true })
		await set.getByLabel("Course rating").fill(rating)
		await set.getByLabel("Slope").fill("133")
	}
	await page.getByRole("button", { name: "Save course" }).click()

	await expect(page.getByRole("heading", { name: courseName, exact: true })).toBeVisible()
	await expect(page.getByText(`Members of ${crew} can change this course.`)).toBeVisible()
	const blueWomen = page.getByRole("region", { name: "Blue, Women" })
	await expect(blueWomen).toContainText("Rating 77.9 · Slope 133")
	await blueWomen.getByText("Par 72").click()
	await expect(blueWomen.getByRole("row", { name: "13 5 4" })).toBeVisible()

	await page.getByRole("link", { name: "Edit" }).click()
	page.once("dialog", (dialog) => void dialog.accept())
	await blueTee.getByRole("button", { name: "Remove tee" }).click()
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("region", { name: "White, Men" })).toBeVisible()
	await expect(blueWomen).toHaveCount(0)
	const original = page.url()

	const samContext = await browser.newContext()
	const sam = await samContext.newPage()
	await newPlayer(sam, "Sam Jones")
	await createGroup(sam, unique("Crew"))
	await openCourses(sam)
	await sam.getByRole("link", { name: courseName }).click()
	await expect(sam.getByText("Another group added this course.")).toBeVisible()
	await expect(sam.getByText(crew)).toHaveCount(0)
	await expect(sam.getByRole("link", { name: "Edit" })).toHaveCount(0)

	await sam.goto(`${original}/edit`)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByRole("alert")).toContainText("You can copy it instead")

	await sam.goto(`${original}/copy`)
	await sam.getByLabel("Course name").fill(courseName)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByRole("alert")).toContainText("already has that name")
	await sam.getByLabel("Course name").fill(`${courseName} East`)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByRole("heading", { name: `${courseName} East` })).toBeVisible()
	await expect(sam.getByRole("region", { name: "White, Women" })).toContainText("Rating 75.4")
	await expect(sam.getByRole("link", { name: "Edit" })).toBeVisible()
	await samContext.close()
})

test("a copy replaces a course whose group has closed", async ({ page }) => {
	const courseName = unique("Pines")
	await newPlayer(page, "Pat Smith")
	await createGroup(page, unique("Crew"))
	const courseId = await page.evaluate(
		async ({ name, holes, groupId }) => {
			const ratingSets = [{ name: "Men", courseRating: 70.1, slope: 128, holes }]
			const response = await fetch("/api/courses", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name,
					groupId,
					timeZone: "America/Chicago",
					tees: [{ name: "White", ratingSets }],
				}),
			})
			return ((await response.json()) as { id: string }).id
		},
		{
			name: courseName,
			holes: PARS.map((par, i) => ({ par, strokeIndex: HANDICAPS[i] })),
			groupId: page.url().split("/").at(-1)!,
		},
	)
	page.once("dialog", (dialog) => void dialog.accept())
	await page.getByRole("button", { name: "Leave group" }).click()
	await expect(page.getByText("You're not in a group yet")).toBeVisible()
	await createGroup(page, unique("Crew"))

	await page.goto(`/courses/${courseId}`)
	await expect(page.getByText("The group that added this course has closed.")).toBeVisible()
	await page.getByRole("link", { name: "Copy" }).click()
	await expect(page.getByLabel("Course name")).toHaveValue(courseName)
	await page.getByLabel("Slope").fill("130")
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("link", { name: "Edit" })).toBeVisible()
	await expect(page.getByText("Slope 130")).toBeVisible()
	await openCourses(page)
	await expect(page.getByRole("link", { name: courseName })).toHaveCount(1)
})

test("the course form fits the screen with the largest text", async ({ page }) => {
	await newPlayer(page, "Pat Smith")
	await createGroup(page, unique("Crew"))
	await page.getByRole("button", { name: "Text size" }).click()
	await page.getByRole("menuitemradio", { name: "Largest" }).click()
	await page.goto("/courses/new")
	await expect(page.getByRole("group", { name: "Hole 18" })).toBeVisible()
	expect(await page.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
