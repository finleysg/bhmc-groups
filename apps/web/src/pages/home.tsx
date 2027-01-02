import { type SubmitEvent, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
	api,
	errorMessage,
	type GroupSummary,
	type MyGame,
	OFFLINE_MESSAGE,
	type Profile,
	type ReceivedInvitation,
} from "@/lib/api"
import { formatTeeTime, formatTime } from "@/lib/game-format"
import { useRequest } from "@/lib/use-request"

type Home =
	| { status: "loading" }
	| { status: "failed"; message: string }
	| {
			status: "loaded"
			groups: GroupSummary[]
			invitations: ReceivedInvitation[]
			games: MyGame[]
	  }

async function loadHome(): Promise<Home> {
	try {
		const [groups, invitations, games] = await Promise.all([
			api.GET("/api/groups"),
			api.GET("/api/invitations"),
			api.GET("/api/games"),
		])
		if (groups.data && invitations.data && games.data) {
			return {
				status: "loaded",
				groups: groups.data,
				invitations: invitations.data,
				games: games.data,
			}
		}
		const error = groups.error ?? invitations.error ?? games.error
		return { status: "failed", message: errorMessage(error) }
	} catch {
		return { status: "failed", message: OFFLINE_MESSAGE }
	}
}

export function HomePage({ profile }: { profile: Profile }) {
	const [home, setHome] = useState<Home>({ status: "loading" })
	const reload = () => void loadHome().then(setHome)

	useEffect(() => {
		void loadHome().then(setHome)
	}, [])

	return (
		<div className="flex max-w-md flex-col gap-4">
			{home.status === "loaded" && home.games.length > 0 && <MyGames games={home.games} />}
			<h1 className="text-2xl font-bold text-primary">Your groups</h1>
			{home.status === "loading" && <p role="status">Loading…</p>}
			{home.status === "failed" && (
				<>
					<FormError message={home.message} />
					<Button className="self-start" onClick={reload}>
						Try again
					</Button>
				</>
			)}
			{home.status === "loaded" && (
				<>
					{home.invitations.map((invitation) => (
						<InvitationCard
							key={invitation.groupId}
							invitation={invitation}
							onDecline={() =>
								// From the current list, because another may have been declined meanwhile.
								setHome((current) =>
									current.status === "loaded"
										? {
												...current,
												invitations: current.invitations.filter(
													({ groupId }) => groupId !== invitation.groupId,
												),
											}
										: current,
								)
							}
						/>
					))}
					{home.groups.length > 0 ? (
						<ul className="flex flex-col gap-2">
							{home.groups.map(({ id, name, memberCount }) => (
								<li key={id}>
									<Link
										to={`/groups/${id}`}
										className="flex items-baseline justify-between gap-4 rounded-xl border bg-card p-4 shadow-xs hover:bg-accent"
									>
										<span className="min-w-0 font-semibold break-words">{name}</span>
										<span className="shrink-0 text-sm text-muted-foreground">
											{memberCount === 1 ? "1 member" : `${memberCount} members`}
										</span>
									</Link>
								</li>
							))}
						</ul>
					) : (
						home.invitations.length === 0 && (
							<p>
								You're not in a group yet. Invitations sent to{" "}
								<strong className="break-all">{profile.email}</strong> appear here. If yours went to
								another address, sign in with that one.
							</p>
						)
					)}
					<CreateGroupCard />
				</>
			)}
		</div>
	)
}

/** The games the player is in. Each opens at their pairing once they have one. */
function MyGames({ games }: { games: MyGame[] }) {
	return (
		<section aria-labelledby="my-games" className="flex flex-col gap-2">
			<h2 id="my-games" className="text-2xl font-bold text-primary">
				Your games
			</h2>
			<ul className="flex flex-col gap-2">
				{games.map(({ id, groupId, groupName, name, startsAt, teeTime, timeZone }) => (
					<li key={id}>
						<Link
							to={`/groups/${groupId}/games/${id}`}
							className="flex flex-col rounded-xl border border-primary bg-card p-4 shadow-xs hover:bg-accent"
						>
							<span className="font-semibold break-words">{name}</span>
							<span className="text-sm break-words text-muted-foreground">{groupName}</span>
							<span className="text-sm">
								{teeTime ? (
									<>
										You tee off at <strong>{formatTeeTime(teeTime, timeZone)}</strong>
									</>
								) : (
									`First tee ${formatTime(startsAt, timeZone)}`
								)}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	)
}

function InvitationCard({
	invitation: { groupId, groupName, invitedBy },
	onDecline,
}: {
	invitation: ReceivedInvitation
	onDecline: () => void
}) {
	const navigate = useNavigate()
	const { busy, error, run } = useRequest()
	const params = { path: { groupId } }

	async function accept() {
		const accepted = await run(async () => {
			const { data, error } = await api.POST("/api/invitations/{groupId}/accept", { params })
			return data ? undefined : errorMessage(error)
		})
		if (accepted) await navigate(`/groups/${groupId}`)
	}

	async function decline() {
		const declined = await run(async () => {
			const { response, error } = await api.POST("/api/invitations/{groupId}/decline", { params })
			return response.ok ? undefined : errorMessage(error)
		})
		if (declined) onDecline()
	}

	return (
		<Card className="border-primary">
			<CardHeader>
				<CardTitle>
					<h2 className="leading-snug break-words">Join {groupName}?</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm break-words">
					{invitedBy} invited you. Members can see your name and handicap index, and any contact
					details you share in your profile.
				</p>
				<FormError message={error} />
				<div className="flex flex-wrap gap-2">
					<Button size="lg" disabled={busy} onClick={() => void accept()}>
						Join
					</Button>
					<Button size="lg" variant="outline" disabled={busy} onClick={() => void decline()}>
						Decline
					</Button>
				</div>
			</CardContent>
		</Card>
	)
}

function CreateGroupCard() {
	const navigate = useNavigate()
	const [name, setName] = useState("")
	const { busy, error, run } = useRequest()

	async function create(event: SubmitEvent) {
		event.preventDefault()
		await run(async () => {
			const { data, error } = await api.POST("/api/groups", { body: { name } })
			if (!data) return errorMessage(error)
			await navigate(`/groups/${data.id}`)
		})
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Create a group</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<form className="flex flex-col gap-4" noValidate onSubmit={(event) => void create(event)}>
					<Field
						id="group-name"
						label="Group name"
						maxLength={60}
						value={name}
						onValueChange={setName}
						error={error}
					/>
					<Button type="submit" size="lg" className="self-start" disabled={busy}>
						{busy ? "Creating…" : "Create group"}
					</Button>
				</form>
			</CardContent>
		</Card>
	)
}
