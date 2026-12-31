import { defineConfig } from "vitest/config"

export default defineConfig({
	test: {
		include: ["test/**/*.test.ts"],
		env: { AUTH_SECRET: "test", MAIL_FROM: "test@example.com", SMTP_URL: "smtp://127.0.0.1:1" },
	},
})
