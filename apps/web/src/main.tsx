import "@fontsource-variable/montserrat"
import "@fontsource-variable/open-sans"
import "./global.css"

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { App } from "./app"

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
)
