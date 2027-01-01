import { Flag, Home, LogOut, UserRound } from "lucide-react"
import { NavLink } from "react-router"

const itemClass =
	"flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-accent aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"

export function SidebarNav({ onSignOut }: { onSignOut: () => void }) {
	return (
		<nav className="flex flex-col gap-1 p-2">
			<NavLink to="/" className={itemClass}>
				<Home className="size-4" />
				Home
			</NavLink>
			<NavLink to="/courses" className={itemClass}>
				<Flag className="size-4" />
				Courses
			</NavLink>
			<NavLink to="/profile" className={itemClass}>
				<UserRound className="size-4" />
				Profile
			</NavLink>
			<button type="button" className={itemClass} onClick={onSignOut}>
				<LogOut className="size-4" />
				Sign out
			</button>
		</nav>
	)
}

export function Sidebar({ onSignOut }: { onSignOut: () => void }) {
	return (
		<aside className="hidden w-60 shrink-0 border-r bg-background lg:block">
			<SidebarNav onSignOut={onSignOut} />
		</aside>
	)
}
