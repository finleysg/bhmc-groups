import { defineConfig, devices } from "@playwright/test"

const PORT = "3499"
// Written by e2e/session.setup.ts.
const storageState = "test-results/session.json"

// Runs the built app the way production does: the API serves the website.
export default defineConfig({
	testDir: "e2e",
	forbidOnly: !!process.env.CI,
	use: {
		baseURL: `http://localhost:${PORT}`,
		// It answers requests before page.route() sees them. The offline tests allow it.
		serviceWorkers: "block",
	},
	projects: [
		{ name: "setup", testMatch: "session.setup.ts" },
		{ name: "phone", use: { ...devices["Pixel 7"], storageState }, dependencies: ["setup"] },
		{
			name: "desktop",
			use: { ...devices["Desktop Chrome"], storageState },
			dependencies: ["setup"],
		},
	],
	webServer: {
		command: "pnpm start",
		env: {
			PORT,
			// Without the key, so tests never use up the real course directory's daily limit.
			GOLF_COURSE_API_KEY: "",
			// Reads each player's address from X-Forwarded-For (see e2e/sign-in.ts).
			PROXY_HOPS: "1",
		},
		url: `http://localhost:${PORT}/api/health`,
	},
})
