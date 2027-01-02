import { type ReactNode, type SubmitEvent, useCallback, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { Loader } from "@/components/loader"
import { SelectField } from "@/components/select-field"
import { TeeSelect } from "@/components/tee-select"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
	api,
	type Entry,
	errorMessage,
	type Game,
	type Group,
	type Pairing,
	type Profile,
	type TeeChoice,
} from "@/lib/api"
import { formatPlayers, formatTee, formatTeeTime, formatTime } from "@/lib/game-format"
import { formatIndex, parseIndex } from "@/lib/profile-format"
import { useRequest } from "@/lib/use-request"

export function GamePage({ profile }: { profile: Profile }) {
	const { groupId, gameId } = useParams() as { groupId: string; gameId: string }
	const load = useCallback(async () => {
		const [game, group] = await Promise.all([
			api.GET("/api/groups/{groupId}/games/{gameId}", { params: { path: { groupId, gameId } } }),
			api.GET("/api/groups/{groupId}", { params: { path: { groupId } } }),
		])
		if (game.data && group.data) return { data: { game: game.data, group: group.data } }
		return { error: game.error ?? group.error }
	}, [groupId, gameId])
	return (
		<Loader key={gameId} load={load}>
			{({ game, group }) => <LoadedGame game={game} group={group} profile={profile} />}
		</Loader>
	)
}

interface Props {
	game: Game
	group: Group
	profile: Profile
	onChange: (game: Game) => void
}

function LoadedGame({ game: loaded, ...rest }: Omit<Props, "onChange">) {
	const [game, onChange] = useState(loaded)
	const { group, profile } = rest
	const props = { ...rest, game, onChange }
	const [round] = game.rounds
	const organizer = group.members.find(({ id }) => id === game.organizerId)
	const canChange = game.canManage && !game.cancelled
	const isOwner = [game.organizerId, group.creatorId].includes(profile.id)
	const scoresPath = `/groups/${group.id}/games/${game.id}/rounds/${round.id}/scores`
	return (
		<div className="flex max-w-md flex-col gap-4">
			<div>
				<Link to={`/groups/${group.id}`} className="text-sm font-medium text-primary underline">
					{group.name}
				</Link>
				<h1 className="text-2xl font-bold break-words text-primary">{game.name}</h1>
			</div>
			{game.cancelled && (
				<p className="border-l-4 border-destructive pl-3 font-semibold">This game is cancelled.</p>
			)}
			{!game.cancelled && round.entries.some(({ status }) => status === "in") && (
				<div className="flex flex-wrap gap-2">
					{game.canManage && (
						<Button asChild size="lg">
							<Link to={scoresPath}>Enter scores</Link>
						</Button>
					)}
					<Button asChild size="lg" variant="outline">
						<Link to={`${scoresPath}?view=leaderboard`}>Leaderboard</Link>
					</Button>
				</div>
			)}
			{!game.cancelled && <MyPairingCard {...props} />}
			<Card>
				<CardContent className="flex flex-col gap-3">
					<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
						<Detail label="First tee">{formatTime(round.startsAt, round.timeZone)}</Detail>
						<Detail label="Course">{round.courseName}</Detail>
						<Detail label="Signup closes">
							{round.signupDeadline
								? formatTime(round.signupDeadline, round.timeZone)
								: "At the first tee time"}
						</Detail>
						<Detail label="Reference tee">{formatTee(round.referenceTee)}</Detail>
						{round.teamSize > 1 && (
							<Detail label="Teams">{round.teamSize === 2 ? "Of two" : "Of four"}</Detail>
						)}
						<Detail label="Organizer">{organizer?.name}</Detail>
					</dl>
					{canChange && (
						<Button asChild variant="outline" className="self-start">
							<Link to={`/groups/${group.id}/games/${game.id}/edit`}>Change setup</Link>
						</Button>
					)}
				</CardContent>
			</Card>
			{!game.cancelled && <MyAnswerCard {...props} />}
			<PairingsCard {...props} />
			<PlayersCard {...props} />
			{canChange && <AddPlayerCard {...props} />}
			{isOwner && !game.cancelled && <OrganizerCard {...props} />}
			{isOwner && <CancelCard {...props} />}
		</div>
	)
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<>
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="min-w-0 break-words">{children}</dd>
		</>
	)
}

/** First on the page, so it's the first thing a player sees when they get to the course. */
function MyPairingCard(props: Props) {
	const [round] = props.game.rounds
	const mine = round.pairings.find(({ slots }) => slots.includes(props.profile.id))
	if (!mine) return null
	return (
		<Card className="border-primary">
			<CardHeader>
				<CardTitle>
					<h2>Your pairing</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<PairingDetails {...props} pairing={mine} showTees />
			</CardContent>
		</Card>
	)
}

function PairingsCard(props: Props) {
	const { game, group } = props
	const { pairings } = game.rounds[0]
	const canChange = game.canManage && !game.cancelled
	if (pairings.length === 0 && !canChange) return null
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Pairings</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				{pairings.length > 0 ? (
					<ol className="divide-y">
						{pairings.map((pairing) => (
							<li key={pairing.id} className="py-3">
								<PairingDetails {...props} pairing={pairing} />
							</li>
						))}
					</ol>
				) : (
					<p className="text-sm">There are no pairings yet.</p>
				)}
				{canChange && (
					<Button asChild variant="outline" className="self-start">
						<Link to={`/groups/${group.id}/games/${game.id}/pairings`}>
							{pairings.length > 0 ? "Change pairings" : "Make pairings"}
						</Link>
					</Button>
				)}
			</CardContent>
		</Card>
	)
}

function PairingDetails({
	game,
	profile,
	pairing: { startsAt, slots },
	showTees = false,
}: Props & { pairing: Pairing; showTees?: boolean }) {
	const { entries, teamSize, timeZone } = game.rounds[0]
	const teams = (teamSize === 2 ? [slots.slice(0, 2), slots.slice(2)] : [slots])
		.map((team) => team.flatMap((id) => entries.find(({ playerId }) => playerId === id) ?? []))
		.filter((team) => team.length > 0)
	return (
		<>
			<p className="text-lg font-semibold">{formatTeeTime(startsAt, timeZone)}</p>
			{teams.length === 0 && <p className="text-sm text-muted-foreground">No players yet</p>}
			{teams.map((team, i) => (
				<div key={i} className="mt-1">
					{teamSize === 2 && <p className="text-sm text-muted-foreground">Team {i + 1}</p>}
					<ul>
						{team.map(({ playerId, name, tee, handicapIndex }) => (
							<li key={playerId} className="break-words">
								<span className={playerId === profile.id ? "font-semibold" : undefined}>
									{name}
									{playerId === profile.id && " (you)"}
								</span>
								{showTees && (
									<span className="block text-sm text-muted-foreground">
										{formatTeeAndIndex(tee, handicapIndex)}
									</span>
								)}
							</li>
						))}
					</ul>
				</div>
			))}
		</>
	)
}

const formatTeeAndIndex = (tee: TeeChoice | null, handicapIndex: number | null) =>
	`${tee ? formatTee(tee) : "Needs a tee"} · ${handicapIndex === null ? "No index" : `Index ${formatIndex(handicapIndex)}`}`

interface Answer {
	status: "in" | "out"
	tee: TeeChoice | null
	handicapIndex: number | null
	notes: string
}

/** Sends answers, for the player or for someone else. */
function useAnswer({ game, group, onChange }: Props) {
	const { busy, error, run } = useRequest()
	const answer = (playerId: string, body: Answer) =>
		run(async () => {
			const path = {
				groupId: group.id,
				gameId: game.id,
				roundId: game.rounds[0].id,
				playerId,
			}
			const { data, error } = await api.PUT(
				"/api/groups/{groupId}/games/{gameId}/rounds/{roundId}/entries/{playerId}",
				{ params: { path }, body },
			)
			if (!data) return errorMessage(error)
			onChange(data)
		})
	return { busy, error, answer }
}

/** An answer of out, which keeps what the player wrote. */
const out = (entry?: Entry): Answer => ({
	status: "out",
	tee: null,
	handicapIndex: null,
	notes: entry?.notes ?? "",
})

function MyAnswerCard(props: Props) {
	const { game, profile } = props
	const [round] = game.rounds
	const entry = round.entries.find(({ playerId }) => playerId === profile.id)
	const status = entry?.status
	const { busy, error, answer } = useAnswer(props)
	const hasStarted = new Date(round.startsAt) <= new Date()
	const place = round.entries
		.filter(({ status }) => status === "waitlisted")
		.findIndex(({ playerId }) => playerId === profile.id)
	const playerCount = round.entries.filter(({ status }) => status === "in").length
	const isFull = round.playerLimit !== null && playerCount >= round.playerLimit
	// The organizer can still take a free place after signup closes.
	const canJoin = round.signupOpen || (game.canManage && !isFull)

	return (
		<Card className="border-primary">
			<CardHeader>
				<CardTitle>
					<h2>
						{status === "in" && "You're in"}
						{status === "waitlisted" && `You're number ${place + 1} on the waitlist`}
						{status === "out" && "You're out"}
						{!status && "Are you in?"}
					</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				{status === "in" && !entry?.tee && (
					<FormError message="The course was changed and doesn't have your tee. Choose another." />
				)}
				{canJoin || status === "in" || status === "waitlisted" ? (
					<PlayerFields
						// Starts over after each change, with what was saved.
						key={JSON.stringify(entry)}
						id="my"
						tees={round.tees}
						tee={entry?.tee ?? null}
						handicapIndex={entry && status !== "out" ? entry.handicapIndex : profile.handicapIndex}
						notes={hasStarted ? undefined : (entry?.notes ?? "")}
						busy={busy}
						submitLabel={
							status === "in" || status === "waitlisted"
								? "Save changes"
								: isFull
									? "Join the waitlist"
									: "I'm in"
						}
						onSubmit={(values) => void answer(profile.id, { status: "in", ...values })}
					>
						{status !== "out" && (
							<Button
								type="button"
								size="lg"
								variant="outline"
								disabled={busy}
								onClick={() => void answer(profile.id, out(entry))}
							>
								I'm out
							</Button>
						)}
					</PlayerFields>
				) : (
					<p className="text-sm">
						Signup has closed. To play, ask the organizer or a player who is in to add you.
					</p>
				)}
				<FormError message={error} />
			</CardContent>
		</Card>
	)
}

/** A player's tee, index, and notes. Leave out `notes` when they can't be changed. */
function PlayerFields({
	id,
	tees,
	submitLabel,
	busy,
	onSubmit,
	children,
	...saved
}: {
	id: string
	tees: TeeChoice[]
	tee: TeeChoice | null
	handicapIndex: number | null
	notes?: string
	submitLabel: string
	busy: boolean
	onSubmit: (values: Omit<Answer, "status">) => void
	children?: ReactNode
}) {
	const [tee, setTee] = useState(saved.tee)
	const [index, setIndex] = useState(formatIndex(saved.handicapIndex))
	const [notes, setNotes] = useState(saved.notes ?? "")
	const [showErrors, setShowErrors] = useState(false)
	const handicapIndex = parseIndex(index)

	function submit(event: SubmitEvent) {
		event.preventDefault()
		setShowErrors(true)
		if (tee && handicapIndex !== undefined) onSubmit({ tee, handicapIndex, notes })
	}

	return (
		<form className="flex flex-col gap-4" noValidate onSubmit={submit}>
			<TeeSelect
				id={`${id}-tee`}
				label="Tee"
				tees={tees}
				value={tee}
				onValueChange={setTee}
				error={showErrors && !tee ? "Choose a tee." : undefined}
			/>
			<Field
				id={`${id}-index`}
				label="Handicap index for this game"
				autoComplete="off"
				value={index}
				onValueChange={setIndex}
				error={
					showErrors && handicapIndex === undefined
						? "Enter an index between +10 and 54, such as 12.3."
						: undefined
				}
			/>
			{saved.notes !== undefined && (
				<Field
					id={`${id}-notes`}
					label="Notes"
					hint="Optional. Everyone in the group can see them."
					autoComplete="off"
					maxLength={200}
					value={notes}
					onValueChange={setNotes}
				/>
			)}
			<div className="flex flex-wrap gap-2">
				<Button type="submit" size="lg" disabled={busy}>
					{submitLabel}
				</Button>
				{children}
			</div>
		</form>
	)
}

function PlayersCard(props: Props) {
	const { entries, playerLimit } = props.game.rounds[0]
	const withStatus = (status: Entry["status"]) => entries.filter((entry) => entry.status === status)
	const players = withStatus("in")
	const lists = [
		{ title: "In", entries: players },
		{ title: "Waitlist", entries: withStatus("waitlisted") },
		{ title: "Out", entries: withStatus("out") },
	]
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Players</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm">{formatPlayers(players.length, playerLimit)}</p>
				{lists.map(
					({ title, entries }) =>
						entries.length > 0 && (
							<section key={title} aria-label={title}>
								<h3 className="text-sm font-semibold">{title}</h3>
								<ol className="divide-y">
									{entries.map((entry) => (
										<PlayerRow key={entry.playerId} {...props} entry={entry} />
									))}
								</ol>
							</section>
						),
				)}
			</CardContent>
		</Card>
	)
}

function PlayerRow({ entry, ...props }: Props & { entry: Entry }) {
	const { game, profile } = props
	const [round] = game.rounds
	const { playerId, name, status, tee, handicapIndex, notes } = entry
	const [editing, setEditing] = useState(false)
	const { busy, error, answer } = useAnswer(props)
	const playerCount = round.entries.filter(({ status }) => status === "in").length
	const isFull = round.playerLimit !== null && playerCount >= round.playerLimit
	// Players change their own answer above.
	const canChange = game.canManage && !game.cancelled && playerId !== profile.id && status !== "out"

	return (
		<li className="flex flex-col gap-3 py-3">
			<div>
				<p className="font-semibold break-words">
					{name}
					{playerId === profile.id && " (you)"}
				</p>
				{status !== "out" && (
					<p className="text-sm text-muted-foreground">{formatTeeAndIndex(tee, handicapIndex)}</p>
				)}
				{notes && <p className="text-sm break-words">{notes}</p>}
			</div>
			{canChange && !editing && (
				<div className="flex flex-wrap gap-2">
					{status === "waitlisted" && !isFull && tee && (
						<Button
							disabled={busy}
							aria-label={`Move ${name} in`}
							onClick={() => void answer(playerId, { status: "in", tee, handicapIndex, notes: "" })}
						>
							Move in
						</Button>
					)}
					{status === "in" && (
						<Button
							variant="outline"
							aria-label={`Change ${name}`}
							onClick={() => setEditing(true)}
						>
							Change
						</Button>
					)}
					<Button
						variant="outline"
						disabled={busy}
						aria-label={`Take ${name} out`}
						onClick={() =>
							window.confirm(`Take ${name} out of this game?`) && void answer(playerId, out())
						}
					>
						Take out
					</Button>
				</div>
			)}
			{editing && (
				<PlayerFields
					id={`player-${playerId}`}
					tees={round.tees}
					tee={tee}
					handicapIndex={handicapIndex}
					busy={busy}
					submitLabel="Save"
					onSubmit={(values) =>
						void answer(playerId, { status: "in", ...values }).then(
							(saved) => saved && setEditing(false),
						)
					}
				>
					<Button type="button" size="lg" variant="outline" onClick={() => setEditing(false)}>
						Cancel
					</Button>
				</PlayerFields>
			)}
			<FormError message={error} />
		</li>
	)
}

function AddPlayerCard(props: Props) {
	const { game, group, profile } = props
	const [round] = game.rounds
	const [playerId, setPlayerId] = useState("")
	const { busy, error, answer } = useAnswer(props)
	const answered = round.entries.filter(({ status }) => status !== "out")
	const others = group.members.filter(
		({ id }) => id !== profile.id && !answered.some(({ playerId }) => playerId === id),
	)
	const player = others.find(({ id }) => id === playerId)
	if (others.length === 0) return null

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Add a player</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<SelectField
					id="add-player"
					label="Player"
					hint="They need to be in the group."
					value={player?.id ?? ""}
					onValueChange={setPlayerId}
				>
					<option value="">Choose a player</option>
					{others.map(({ id, name }) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
				</SelectField>
				{player && (
					<PlayerFields
						key={player.id}
						id="added"
						tees={round.tees}
						tee={null}
						handicapIndex={player.handicapIndex}
						busy={busy}
						submitLabel={`Add ${player.name}`}
						onSubmit={(values) => void answer(player.id, { status: "in", ...values })}
					/>
				)}
				<FormError message={error} />
			</CardContent>
		</Card>
	)
}

function OrganizerCard({ game, group, onChange }: Props) {
	const [organizerId, setOrganizerId] = useState("")
	const { busy, error, run } = useRequest()
	const others = group.members.filter(({ id }) => id !== game.organizerId)
	const next = others.find(({ id }) => id === organizerId)
	if (others.length === 0) return null

	async function change(event: SubmitEvent) {
		event.preventDefault()
		if (!next) return
		await run(async () => {
			const { data, error } = await api.PUT("/api/groups/{groupId}/games/{gameId}/organizer", {
				params: { path: { groupId: group.id, gameId: game.id } },
				body: { organizerId: next.id },
			})
			if (!data) return errorMessage(error)
			onChange(data)
		})
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Hand over the game</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<form className="flex flex-col gap-4" onSubmit={(event) => void change(event)}>
					<SelectField
						id="organizer"
						label="New organizer"
						hint="They don't have to be playing."
						value={next?.id ?? ""}
						onValueChange={setOrganizerId}
					>
						<option value="">Choose a member</option>
						{others.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</SelectField>
					<FormError message={error} />
					<Button type="submit" variant="outline" className="self-start" disabled={busy || !next}>
						Make organizer
					</Button>
				</form>
			</CardContent>
		</Card>
	)
}

function CancelCard({ game, group, onChange }: Props) {
	const navigate = useNavigate()
	const { busy, error, run } = useRequest()
	const params = { path: { groupId: group.id, gameId: game.id } }

	async function cancel(cancelled: boolean) {
		if (cancelled && !window.confirm(`Cancel ${game.name}?`)) return
		await run(async () => {
			const { data, error } = await api.PUT("/api/groups/{groupId}/games/{gameId}/cancelled", {
				params,
				body: { cancelled },
			})
			if (!data) return errorMessage(error)
			onChange(data)
		})
	}

	async function remove() {
		if (!window.confirm(`Delete ${game.name} for good?`)) return
		const removed = await run(async () => {
			const { response, error } = await api.DELETE("/api/groups/{groupId}/games/{gameId}", {
				params,
			})
			return response.ok ? undefined : errorMessage(error)
		})
		if (removed) await navigate(`/groups/${group.id}`, { replace: true })
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{game.cancelled ? "Reinstate or delete" : "Cancel the game"}</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm">
					{game.cancelled
						? "Reinstating brings the game back with the same players. Deleting removes it for everyone and can't be undone."
						: "It stays in the group's list, marked as cancelled, and you can reinstate it. Players aren't emailed, so let them know."}
				</p>
				<FormError message={error} />
				<div className="flex flex-wrap gap-2">
					{game.cancelled ? (
						<>
							<Button disabled={busy} onClick={() => void cancel(false)}>
								Reinstate
							</Button>
							<Button variant="outline" disabled={busy} onClick={() => void remove()}>
								Delete for good
							</Button>
						</>
					) : (
						<Button variant="outline" disabled={busy} onClick={() => void cancel(true)}>
							Cancel game
						</Button>
					)}
				</div>
			</CardContent>
		</Card>
	)
}
