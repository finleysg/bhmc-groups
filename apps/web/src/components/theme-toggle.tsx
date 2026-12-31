import { Moon, Sun } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"

export function ThemeToggle() {
	const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))

	function toggle() {
		const next = !dark
		setDark(next)
		document.documentElement.classList.toggle("dark", next)
		try {
			localStorage.setItem("theme", next ? "dark" : "light")
		} catch {
			// The theme still applies for this visit when storage is unavailable.
		}
	}

	return (
		<Button
			variant="ghost"
			size="icon"
			className="text-header-foreground hover:bg-white/10"
			onClick={toggle}
			aria-label="Toggle theme"
		>
			{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
		</Button>
	)
}
