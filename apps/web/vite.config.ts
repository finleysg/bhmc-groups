import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig({
	plugins: [
		react(),
		tailwindcss(),
		// Keeps a copy of the website on the device, so it opens without a connection. A new version
		// is fetched in the background and used the next time a page loads.
		VitePWA({
			injectRegister: "script-defer",
			manifest: {
				name: "BHMC Groups",
				short_name: "BHMC Groups",
				display: "standalone",
				background_color: "#0c5e64",
				theme_color: "#0c5e64",
				icons: [
					{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
					{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
				],
			},
			workbox: {
				// Without these, a new version waits until every open tab is closed.
				skipWaiting: true,
				clientsClaim: true,
				globPatterns: ["**/*.{html,js,css,svg}", "**/*-latin-wght-normal-*.woff2"],
				navigateFallbackDenylist: [/^\/api\//],
			},
		}),
	],
	resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
	server: {
		port: 3400,
		strictPort: true,
		// Keeps the Host header, which the API compares with Origin.
		proxy: { "/api": { target: "http://localhost:3401", changeOrigin: false } },
	},
})
