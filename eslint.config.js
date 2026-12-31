import reactHooks from "eslint-plugin-react-hooks"
import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"

export default defineConfig(
	globalIgnores(["**/dist", "playwright-report", "test-results"]),
	{
		files: ["**/*.ts", "**/*.tsx"],
		extends: [tseslint.configs.recommendedTypeChecked],
		languageOptions: {
			parserOptions: { projectService: true },
		},
	},
	{
		files: ["apps/web/**/*.{ts,tsx}"],
		extends: [reactHooks.configs.flat.recommended],
	},
)
