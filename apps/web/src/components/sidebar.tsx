import { Home } from "lucide-react"

export function SidebarNav() {
	return (
		<nav className="flex flex-col gap-1 p-2">
			<a
				href="/"
				aria-current="page"
				className="flex items-center gap-3 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
			>
				<Home className="size-4" />
				Home
			</a>
		</nav>
	)
}

export function Sidebar() {
	return (
		<aside className="hidden w-60 shrink-0 border-r bg-background lg:block">
			<SidebarNav />
		</aside>
	)
}
