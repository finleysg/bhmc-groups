import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
	plugins: [react(), tailwindcss()],
	resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
	server: {
		port: 3400,
		strictPort: true,
		// Keeps the Host header, which the API compares with Origin.
		proxy: { "/api": { target: "http://localhost:3401", changeOrigin: false } },
	},
})
