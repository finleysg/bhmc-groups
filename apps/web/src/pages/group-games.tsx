import { useCallback } from "react"
import { Link } from "react-router"

import { Loader } from "@/components/loader"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api, type GameSummary } from "@/lib/api"
import { formatPlayers, formatTime } from "@/lib/game-format"

const ANSWERS = { in: "You're in", waitlisted: "You're on the waitlist", out: "You're out" }

// A round lasts most of a day, so today's game stays with the ones to come.
const DAY = 24 * 60 * 60_000
const isPast = ({ startsAt }: GameSummary) => Date.now() - Date.parse(startsAt) > DAY

export function GamesCard({ groupId }: { groupId: string }) {
	const load = useCallback(
		() => api.GET("/api/groups/{groupId}/games", { params: { path: { groupId } } }),
		[groupId],
	)
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Games</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<Loader load={load}>
					{(games) => {
						const past = games.filter(isPast).reverse()
						const upcoming = games.filter((game) => !isPast(game))
						return (
							<>
								{upcoming.length > 0 ? (
									<GameList groupId={groupId} games={upcoming} />
								) : (
									<p className="text-sm">No games coming up.</p>
								)}
								{past.length > 0 && (
									<details>
										<summary className="cursor-pointer py-2 text-sm font-medium text-primary">
											Past games
										</summary>
										<GameList groupId={groupId} games={past} />
									</details>
								)}
							</>
						)
					}}
				</Loader>
				<Button asChild size="lg" className="self-start">
					<Link to={`/groups/${groupId}/games/new`}>Create a game</Link>
				</Button>
			</CardContent>
		</Card>
	)
}

function GameList({ groupId, games }: { groupId: string; games: GameSummary[] }) {
	return (
		<ul className="flex flex-col gap-2">
			{games.map(
				({ id, name, startsAt, timeZone, playerCount, playerLimit, myStatus, cancelled }) => (
					<li key={id}>
						<Link
							to={`/groups/${groupId}/games/${id}`}
							className="flex flex-col rounded-lg border p-3 hover:bg-accent"
						>
							<span className="font-semibold break-words">{name}</span>
							<span className="text-sm text-muted-foreground">
								{formatTime(startsAt, timeZone)}
							</span>
							{cancelled ? (
								<span className="text-sm font-semibold">Cancelled</span>
							) : (
								<span className="text-sm">
									{formatPlayers(playerCount, playerLimit)} ·{" "}
									{myStatus ? ANSWERS[myStatus] : "You haven't answered"}
								</span>
							)}
						</Link>
					</li>
				),
			)}
		</ul>
	)
}
