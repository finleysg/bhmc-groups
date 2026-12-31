import { defineConfig, devices } from "@playwright/test"

const PORT = "3499"

// Runs the built app the way production does: the API serves the website.
export default defineConfig({
	testDir: "e2e",
	forbidOnly: !!process.env.CI,
	use: { baseURL: `http://localhost:${PORT}` },
	projects: [
		{ name: "phone", use: devices["Pixel 7"] },
		{ name: "desktop", use: devices["Desktop Chrome"] },
	],
	webServer: {
		command: "pnpm start",
		env: { PORT },
		url: `http://localhost:${PORT}/api/health`,
	},
})
