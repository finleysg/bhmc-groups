import { Menu } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

import { SidebarNav } from "./sidebar"
import { TextSizeControl } from "./text-size-control"
import { ThemeToggle } from "./theme-toggle"

/** Without onSignOut, there is no menu, because nobody is signed in. */
export function Header({ onSignOut }: { onSignOut?: () => void }) {
	const [open, setOpen] = useState(false)

	return (
		<header className="sticky top-0 z-40 border-b bg-header text-header-foreground">
			<div className="flex min-h-14 flex-wrap items-center gap-4 px-4 py-2 lg:px-6">
				{onSignOut && (
					<Button
						variant="ghost"
						size="icon"
						className="text-header-foreground hover:bg-white/10 lg:hidden"
						onClick={() => setOpen(true)}
						aria-label="Open menu"
					>
						<Menu className="size-5" />
					</Button>
				)}

				<Link to="/" className="font-heading font-bold">
					BHMC Groups
				</Link>

				<div className="ml-auto flex items-center gap-2">
					<TextSizeControl />
					<ThemeToggle />
				</div>
			</div>

			{onSignOut && (
				<Sheet open={open} onOpenChange={setOpen}>
					<SheetContent side="left" className="w-60 p-0" aria-describedby={undefined}>
						<SheetTitle className="sr-only">Navigation</SheetTitle>
						<div className="pt-12" onClick={() => setOpen(false)}>
							<SidebarNav onSignOut={onSignOut} />
						</div>
					</SheetContent>
				</Sheet>
			)}
		</header>
	)
}
