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
	await page.getByRole("link", { name: "Enter it yourself" }).click()
	await expect(page.getByLabel("Time zone")).toHaveValue("America/Chicago")
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("alert")).toHaveText([
		"Enter a name for the course.",
		"Enter the course's city.",
		"Two letters, such as MN.",
		"Enter a name.",
		"Enter a rating from 40 to 90, such as 71.3.",
		"Enter a slope from 55 to 155.",
		"Hole 1 needs a handicap from 1 to 18.",
	])

	await page.getByLabel("Course name").fill(courseName)
	await page.getByLabel("City").fill("Coon Rapids")
	await page.getByLabel("State").fill("mn")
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
	await expect(sam.getByLabel("Course name")).toHaveValue(courseName)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByText("Coon Rapids, MN. Central time.")).toBeVisible()
	await expect(sam.getByRole("region", { name: "White, Women" })).toContainText("Rating 75.4")
	await expect(sam.getByRole("link", { name: "Edit" })).toBeVisible()

	// Another copy in the same group needs its own name.
	await sam.getByRole("link", { name: "Copy" }).click()
	await expect(sam.getByText("needs a different name")).toBeVisible()
	await expect(sam.getByLabel("Course name")).toHaveValue(courseName)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByRole("alert")).toContainText("already has a course with that name")
	await sam.getByLabel("Course name").fill(`${courseName} East`)
	await sam.getByRole("button", { name: "Save course" }).click()
	await expect(sam.getByRole("heading", { name: `${courseName} East` })).toBeVisible()
	await openCourses(sam)
	// The original and both of Sam's.
	await expect(sam.getByRole("link", { name: courseName })).toHaveCount(3)
	await samContext.close()
})

test("the course form fits the screen with the largest text", async ({ page }) => {
	await newPlayer(page, "Pat Smith")
	await createGroup(page, unique("Crew"))
	await page.getByRole("button", { name: "Text size" }).click()
	await page.getByRole("menuitemradio", { name: "Largest" }).click()
	await page.goto("/courses/new/manual")
	await expect(page.getByRole("group", { name: "Hole 18" })).toBeVisible()
	expect(await page.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test("a player finds a course in the directory and corrects it", async ({ page }) => {
	// The API tests cover the directory itself. Made-up data, because the real data can't be published.
	const courseName = unique("Pines")
	const summary = {
		name: courseName,
		city: "Springfield",
		state: "MN",
		updatedAt: "2026-11-20T20:53:44.000Z",
	}
	const holes = PARS.map((par, i) => ({ par, strokeIndex: i === 17 ? null : HANDICAPS[i] }))
	const men = (courseRating: number) => ({ name: "Men", courseRating, slope: 128, holes })
	const searches: string[] = []
	await page.route("**/api/course-directory**", async (route) => {
		const { searchParams } = new URL(route.request().url())
		searches.push(searchParams.get("more") ?? "saved")
		const more = searchParams.get("more") === "true"
		const saved = { ...summary, id: "aaaaaaaa", name: "Another Course" }
		await route.fulfill({
			json: { courses: [more ? { ...summary, id: "bbbbbbbb" } : saved], hasMore: !more },
		})
	})
	await page.route("**/api/course-directory/bbbbbbbb?*", (route) =>
		route.fulfill({
			json: {
				...summary,
				id: "bbbbbbbb",
				tees: [
					{ name: "Blue", ratingSets: [men(72.3)] },
					{ name: "White", ratingSets: [men(70.1)] },
				],
			},
		}),
	)

	await newPlayer(page, "Pat Smith")
	await createGroup(page, unique("Crew"))
	await openCourses(page)
	await page.getByRole("link", { name: "Add a course" }).click()
	await page.getByLabel("Course, club, or city").fill("pines")
	expect(searches).toEqual([])
	await page.getByRole("button", { name: "Search" }).click()
	await expect(page.getByRole("link", { name: "Another Course" })).toBeVisible()
	await page.getByRole("button", { name: "More" }).click()
	await page.getByRole("link", { name: courseName }).click()
	expect(searches).toEqual(["saved", "true"])

	await expect(page.getByText("last updated November 20, 2026")).toBeVisible()
	await expect(page.getByLabel("Time zone")).toHaveValue("America/Chicago")
	// Going back shows the same results without another request.
	await page.goBack()
	await page.getByRole("link", { name: courseName }).click()
	expect(searches).toHaveLength(2)

	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("alert")).toHaveText([
		"Hole 18 needs a handicap from 1 to 18.",
		"Hole 18 needs a handicap from 1 to 18.",
	])
	// Corrected on one tee, then used for the other.
	const blue = page.getByRole("group", { name: "Blue" })
	await blue.getByText("Holes: par 72").click()
	await hole(blue, 18).getByLabel("Handicap").fill("14")
	await blue.getByRole("button", { name: "Use these holes for every Men rating" }).click()
	await expect(page.getByRole("alert")).toHaveCount(0)

	// The made-up course isn't in the real central store, so save it without the reference.
	await page.route("**/api/courses", async (route) => {
		const body = route.request().postDataJSON() as { directoryId?: string }
		expect(body.directoryId).toBe("bbbbbbbb")
		await route.continue({ postData: JSON.stringify({ ...body, directoryId: undefined }) })
	})
	await page.getByRole("button", { name: "Save course" }).click()
	await expect(page.getByRole("region", { name: "White, Men" })).toContainText("Rating 70.1")
	await expect(page.getByText("Springfield, MN. Central time.")).toBeVisible()
})

test("a directory course without 18-hole tees says so", async ({ page }) => {
	await page.route("**/api/course-directory/cccccccc?*", (route) =>
		route.fulfill({
			json: {
				id: "cccccccc",
				name: "Pines Short Nine",
				city: "Springfield",
				state: "MN",
				updatedAt: "2026-11-20T20:53:44.000Z",
				tees: [],
			},
		}),
	)
	await newPlayer(page, "Pat Smith")
	await createGroup(page, unique("Crew"))
	await page.goto("/courses/new/cccccccc?updatedAt=2026-11-20T20:53:44.000Z")
	await expect(page.getByText("has no 18-hole tees for this course")).toBeVisible()
	await expect(page.getByLabel("Course name")).toHaveValue("Pines Short Nine")
	await expect(page.getByLabel("Tee name")).toHaveValue("")
})

test("a copy needs a new name only in the group that has the original", async ({ page }) => {
	const [crew, other] = [unique("Crew"), unique("Other")]
	await newPlayer(page, "Pat Smith")
	await createGroup(page, crew)
	await page.goto("/")
	await createGroup(page, other)
	// Also without a city and state, like a course from before those were asked for.
	const course = { id: "old", name: "Pines", city: "", state: "", groupName: crew }
	const ratingSets = [
		{
			name: "Men",
			courseRating: 70.1,
			slope: 128,
			holes: PARS.map((par, i) => ({ par, strokeIndex: HANDICAPS[i] })),
		},
	]
	await page.route("**/api/courses", (route) => route.fulfill({ json: [course] }))
	await page.route("**/api/courses/old", (route) =>
		route.fulfill({
			json: {
				...course,
				timeZone: "America/Chicago",
				version: 1,
				tees: [{ name: "White", ratingSets }],
			},
		}),
	)

	await openCourses(page)
	const link = page.getByRole("link", { name: "Pines" })
	await expect(link).toHaveText(`PinesAdded by ${crew}`)
	await link.click()
	await expect(page.getByText(/^Central time\./)).toBeVisible()

	await page.getByRole("link", { name: "Copy" }).click()
	const hint = page.getByText("needs a different name")
	await expect(page.getByLabel("Course name")).toHaveValue("Pines")
	await expect(hint).toBeHidden()
	await page.getByLabel("Group", { exact: true }).selectOption(crew)
	await expect(hint).toBeVisible()
	await page.getByLabel("Group", { exact: true }).selectOption(other)
	await expect(hint).toBeHidden()
	await expect(page.getByLabel("Course name")).toHaveValue("Pines")
})

test("a player without a group is told before the directory is used", async ({ page }) => {
	let requests = 0
	await page.route("**/api/course-directory**", (route) => {
		requests++
		return route.abort()
	})
	await page.route("**/api/course-directory/**", (route) => {
		requests++
		return route.abort()
	})
	await newPlayer(page, "Pat Smith")
	for (const path of ["/courses/new", "/courses/new/bbbbbbbb?updatedAt=2026-11-20T20:53:44.000Z"]) {
		await page.goto(path)
		await expect(page.getByText("A course belongs to a group")).toBeVisible()
		await expect(page.getByRole("button", { name: "Search" })).toHaveCount(0)
	}
	expect(requests).toBe(0)
})
