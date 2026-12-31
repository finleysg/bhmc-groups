import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

const include = ["test/**/*.test.ts"]

// Scores are calculated on the server and on phones, so every test runs in both.
export default defineConfig({
	test: {
		projects: [
			{ test: { name: "node", include } },
			{
				test: {
					name: "browser",
					include,
					browser: {
						enabled: true,
						headless: true,
						screenshotFailures: false,
						provider: playwright(),
						instances: [{ browser: "chromium" }],
					},
				},
			},
		],
	},
})
