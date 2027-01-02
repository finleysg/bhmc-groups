import { Check, ChevronLeft, ChevronRight } from "lucide-react"
import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { type Basis, strokesOnHole } from "scoring"

import { FormError } from "@/components/form-message"
import { SelectField } from "@/components/select-field"
import { Button } from "@/components/ui/button"
import type { Scoreboard } from "@/lib/api"
import { formatTeeTime } from "@/lib/game-format"
import {
	type HoleValue,
	leaderboard,
	type PendingScore,
	referenceHoles,
	type RoundPath,
	roundOf,
	type ScoredPlayer,
	scoredPlayers,
	useScoreboard,
} from "@/lib/scoreboard"
import { cn } from "@/lib/utils"

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1)
const LOW = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const HIGH = [10, 11, 12, 13, 14, 15, 16, 17, 18]

/** Score entry and the leaderboard on one page, so switching keeps the scorekeeper's place. */
export function ScoresPage({ playerId }: { playerId: string }) {
	const path = useParams() as unknown as RoundPath
	// The key starts over for another round.
	return <RoundScores key={path.roundId} path={path} playerId={playerId} />
}

function RoundScores({ path, playerId }: { path: RoundPath; playerId: string }) {
	const scoreboard = useScoreboard(path)
	const { board, updatedAt, failure, pending, refusal, refresh, send } = scoreboard
	const [params, setParams] = useSearchParams()
	const canScore = board !== undefined && board.game.canManage && !board.game.cancelled
	const view = !canScore || params.get("view") === "leaderboard" ? "leaderboard" : "scores"
	const failed = pending.filter(({ failed }) => failed)

	return (
		<div className="sunlight -m-4 bg-background p-4 text-lg text-foreground lg:-m-6 lg:p-6">
			<div className="flex max-w-md flex-col gap-3">
				<h1 className="text-lg leading-tight font-bold break-words">
					<Link
						to={`/groups/${path.groupId}/games/${path.gameId}`}
						className="text-primary underline"
					>
						{board?.game.name ?? "Back to the game"}
					</Link>
				</h1>
				{!board && !failure && <p role="status">Loading…</p>}
				{!board && failure && (
					<>
						<FormError message={failure} />
						<Button className="h-14 self-start text-lg" onClick={() => void refresh()}>
							Try again
						</Button>
					</>
				)}
				{board && (
					<>
						{board.game.cancelled && <FormError message="This game is cancelled." />}
						{canScore && (
							<Choices
								label="View"
								options={[
									["scores", "Scores"],
									["leaderboard", "Leaderboard"],
								]}
								value={view}
								onChange={(view) => setParams({ view }, { replace: true })}
							/>
						)}
						{failure && updatedAt && (
							<FormError
								message={`Not updating. These are the scores from ${updatedAt.toLocaleTimeString()}. ${failure}`}
							/>
						)}
						<FormError message={refusal} />
						{failed.map((change) => (
							<FailedScore
								key={change.id}
								change={change}
								board={board}
								onRetry={() => void send(change)}
							/>
						))}
						{canScore && (
							// Stays on the page, to keep its place.
							<div hidden={view !== "scores"}>
								<ScoreEntry
									board={board}
									roundId={path.roundId}
									playerId={playerId}
									pending={pending}
									onScore={(change) => void send(change)}
									onFinish={() => setParams({ view: "leaderboard" }, { replace: true })}
								/>
							</div>
						)}
						{view === "leaderboard" && (
							<Leaderboard board={board} roundId={path.roundId} playerId={playerId} />
						)}
					</>
				)}
			</div>
		</div>
	)
}

/** Buttons of which one is always chosen. */
function Choices<T extends string>({
	label,
	options,
	value,
	onChange,
}: {
	label: string
	options: [T, string][]
	value: T
	onChange: (value: T) => void
}) {
	return (
		<div role="group" aria-label={label} className="flex rounded-md border">
			{options.map(([option, text]) => (
				<button
					key={option}
					type="button"
					aria-pressed={option === value}
					onClick={() => onChange(option)}
					className={cn(
						"min-h-12 flex-1 px-2 font-semibold first:rounded-l-md last:rounded-r-md",
						option === value && "bg-primary text-primary-foreground underline",
					)}
				>
					{text}
				</button>
			))}
		</div>
	)
}

function FailedScore({
	change: { playerId, hole, value },
	board,
	onRetry,
}: {
	change: PendingScore
	board: Scoreboard
	onRetry: () => void
}) {
	const name = board.game.rounds
		.flatMap(({ entries }) => entries)
		.find((entry) => entry.playerId === playerId)?.name
	return (
		<div role="alert" className="flex items-center gap-3 border-l-4 border-destructive pl-3">
			<p className="min-w-0 flex-1 font-semibold break-words">
				Not saved: {name}, {describe(value)} on hole {hole}
			</p>
			<Button className="h-14 text-lg" onClick={onRetry}>
				Try again
			</Button>
		</div>
	)
}

const describe = (value: HoleValue) =>
	value === "unplayed" ? "no score" : value === "pickup" ? "picked up" : value

/** The players who can be scored together: each pairing, and then anyone who isn't in one. */
function scoringGroups(board: Scoreboard, roundId: string, players: ScoredPlayer[]) {
	const { pairings, timeZone } = roundOf(board, roundId)
	const paired = pairings.map(({ id, startsAt, slots }) => ({
		id,
		label: formatTeeTime(startsAt, timeZone),
		players: slots.flatMap((slot) => players.find(({ id }) => id === slot) ?? []),
	}))
	const others = players.filter(({ id }) => !pairings.some(({ slots }) => slots.includes(id)))
	return [...paired, { id: "others", label: "Not in a pairing", players: others }].filter(
		({ players }) => players.length > 0,
	)
}

function ScoreEntry({
	board,
	roundId,
	playerId,
	pending,
	onScore,
	onFinish,
}: {
	board: Scoreboard
	roundId: string
	playerId: string
	pending: PendingScore[]
	onScore: (change: PendingScore) => void
	onFinish: () => void
}) {
	const groups = scoringGroups(board, roundId, scoredPlayers(board, roundId))
	const [groupId, setGroupId] = useState<string>()
	const group =
		groups.find(({ id }) => id === groupId) ??
		groups.find(({ players }) => players.some(({ id }) => id === playerId)) ??
		groups.at(0)
	if (!group) return <p>Nobody is in this game yet.</p>
	return (
		<div className="flex flex-col gap-4">
			<PairingEntry
				// Starts at the other pairing's own hole.
				key={group.id}
				players={group.players}
				reference={referenceHoles(board, roundId)}
				pending={pending}
				onScore={onScore}
				onFinish={onFinish}
			/>
			{groups.length > 1 && (
				<SelectField
					id="pairing"
					label="Keeping score for"
					value={group.id}
					onValueChange={setGroupId}
				>
					{groups.map(({ id, label, players }) => (
						<option key={id} value={id}>
							{label}: {players.map(({ name }) => name).join(", ")}
						</option>
					))}
				</SelectField>
			)}
		</div>
	)
}

function PairingEntry({
	players,
	reference,
	pending,
	onScore,
	onFinish,
}: {
	players: ScoredPlayer[]
	reference: ScoredPlayer["holes"]
	pending: PendingScore[]
	onScore: (change: PendingScore) => void
	onFinish: () => void
}) {
	const pendingScore = (player: ScoredPlayer, hole: number) =>
		pending.find((change) => change.playerId === player.id && change.hole === hole)
	const valueOf = (player: ScoredPlayer, hole: number) =>
		pendingScore(player, hole)?.value ?? player.scores[hole - 1].value
	const needsScore = (player: ScoredPlayer, hole: number) => valueOf(player, hole) === "unplayed"
	const isDone = (hole: number) => !players.some((player) => needsScore(player, hole))

	const [hole, setHole] = useState(() => HOLES.find((hole) => !isDone(hole)) ?? 18)
	const [chosenId, setChosenId] = useState<string>()
	const [showHigh, setShowHigh] = useState(false)
	const chosen =
		players.find(({ id }) => id === chosenId) ??
		players.find((player) => needsScore(player, hole)) ??
		players[0]
	const change = pendingScore(chosen, hole)
	const { par, strokeIndex } = reference[hole - 1]

	function goTo(next: number) {
		setHole(next)
		setChosenId(undefined)
		setShowHigh(false)
	}

	function enter(value: HoleValue) {
		const { version, value: current } = chosen.scores[hole - 1]
		if (value !== current) {
			const id = crypto.randomUUID()
			onScore({ id, playerId: chosen.id, hole, value, version, failed: false })
		}
		setShowHigh(false)
		if (value === "unplayed") {
			setChosenId(chosen.id)
			return
		}
		// The next player down who still needs a score, or nobody new when the hole is done.
		const position = players.indexOf(chosen)
		const next = [...players.slice(position + 1), ...players.slice(0, position)].find((player) =>
			needsScore(player, hole),
		)
		setChosenId((next ?? chosen).id)
	}

	const keyClass = "h-14 px-0 text-3xl font-bold"
	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-center justify-between gap-2">
				<Button
					variant="outline"
					className="size-14"
					aria-label="Previous hole"
					disabled={hole === 1}
					onClick={() => goTo(hole - 1)}
				>
					<ChevronLeft className="size-8" />
				</Button>
				<div className="text-center">
					<h2 className="text-3xl leading-tight font-bold">Hole {hole}</h2>
					<p>
						Par {par} · Handicap {strokeIndex}
					</p>
				</div>
				<Button
					variant="outline"
					className="size-14"
					aria-label="Next hole"
					disabled={hole === 18}
					onClick={() => goTo(hole + 1)}
				>
					<ChevronRight className="size-8" />
				</Button>
			</div>

			<ul aria-label="Players" className="flex flex-col gap-2">
				{players.map((player) => (
					<li key={player.id}>
						<PlayerButton
							player={player}
							hole={hole}
							par={par}
							value={valueOf(player, hole)}
							change={pendingScore(player, hole)}
							isChosen={player === chosen}
							onChoose={() => {
								setChosenId(player.id)
								setShowHigh(false)
							}}
						/>
					</li>
				))}
			</ul>

			<div role="group" aria-label={`Score for ${chosen.name}`} className="grid grid-cols-4 gap-2">
				{(showHigh ? HIGH : LOW).map((strokes) => (
					<Button
						key={strokes}
						variant="outline"
						className={keyClass}
						// One change to a score at a time, so each one starts from the last.
						disabled={!!change}
						onClick={() => enter(strokes)}
					>
						{strokes}
					</Button>
				))}
				<Button
					variant="outline"
					className={keyClass}
					aria-label="Picked up"
					disabled={!!change}
					onClick={() => enter("pickup")}
				>
					X
				</Button>
				<Button
					variant="outline"
					className="h-14 px-0 text-xl font-bold"
					aria-label={showHigh ? "Show 1 to 9" : "Show 10 and up"}
					onClick={() => setShowHigh(!showHigh)}
				>
					{showHigh ? "1–9" : "10+"}
				</Button>
				<Button
					variant="outline"
					className="h-14 px-0 text-lg font-semibold"
					disabled={!!change || needsScore(chosen, hole)}
					onClick={() => enter("unplayed")}
				>
					Clear
				</Button>
			</div>

			<Button
				variant={isDone(hole) ? "default" : "outline"}
				className="h-14 text-xl font-bold"
				onClick={() => (hole === 18 ? onFinish() : goTo(hole + 1))}
			>
				{hole === 18 ? "See the leaderboard" : `Go to hole ${hole + 1}`}
			</Button>

			<section aria-labelledby="all-holes" className="flex flex-col gap-2">
				<h2 id="all-holes" className="font-semibold">
					{HOLES.filter(isDone).length} of 18 holes done
				</h2>
				<div className="grid grid-cols-6 gap-2">
					{HOLES.map((number) => (
						<button
							key={number}
							type="button"
							aria-label={`Hole ${number}, ${isDone(number) ? "done" : "not done"}`}
							aria-current={number === hole || undefined}
							onClick={() => goTo(number)}
							className={cn(
								"flex h-12 items-center justify-center rounded-md border font-semibold",
								number === hole && "bg-primary text-primary-foreground",
							)}
						>
							{number}
							{isDone(number) && <Check className="size-4" strokeWidth={3} />}
						</button>
					))}
				</div>
			</section>
		</div>
	)
}

function PlayerButton({
	player: { name, holes, handicap },
	hole,
	par,
	value,
	change,
	isChosen,
	onChoose,
}: {
	player: ScoredPlayer
	hole: number
	/** What the page shows for the hole, which this player's tee can differ from. */
	par: number
	value: HoleValue
	change?: PendingScore
	isChosen: boolean
	onChoose: () => void
}) {
	const own = holes[hole - 1]
	const strokes = handicap === null ? 0 : strokesOnHole(handicap, own.strokeIndex)
	const details = [
		own.par !== par && `Par ${own.par}`,
		handicap === null && "No handicap",
		// Dots can't show this.
		strokes < 0 && `Gives back ${formatStrokes(-strokes)}`,
		change && (change.failed ? "Not saved" : "Saving…"),
	].filter(Boolean)
	return (
		<button
			type="button"
			aria-pressed={isChosen}
			onClick={onChoose}
			className={cn(
				"flex min-h-16 w-full items-center justify-between gap-3 rounded-md border px-3 py-1 text-left",
				isChosen && "border-primary bg-accent ring-2 ring-primary",
			)}
		>
			<span className="min-w-0">
				<span className="block leading-tight font-semibold break-words">{name}</span>
				<span className="block leading-tight text-muted-foreground">
					{strokes > 0 && (
						<>
							<span aria-hidden>{"●".repeat(strokes)} </span>
							<span className="sr-only">{formatStrokes(strokes)} </span>
						</>
					)}
					{details.join(" · ")}
				</span>
			</span>
			<Score value={value} par={own.par} />
		</button>
	)
}

const formatStrokes = (count: number) => `${count} ${count === 1 ? "stroke" : "strokes"}`

/** A gross score as on a paper scorecard: circled under par, and in a square over par. */
function Score({ value, par }: { value: HoleValue; par: number }) {
	return (
		<span
			className={cn(
				"flex h-12 min-w-12 shrink-0 items-center justify-center px-1 text-4xl leading-none font-bold",
				typeof value === "number" && value !== par && "border-2 border-foreground",
				typeof value === "number" && value < par && "rounded-full",
			)}
		>
			{value === "unplayed" && (
				<>
					<span aria-hidden>–</span>
					<span className="sr-only">No score</span>
				</>
			)}
			{value === "pickup" && (
				<>
					<span aria-hidden>X</span>
					<span className="sr-only">Picked up</span>
				</>
			)}
			{typeof value === "number" && value}
		</span>
	)
}

const BASES: [Basis, string][] = [
	["net", "Net"],
	["gross", "Gross"],
	["points", "Points"],
]

function Leaderboard({
	board,
	roundId,
	playerId,
}: {
	board: Scoreboard
	roundId: string
	playerId: string
}) {
	const [basis, setBasis] = useState<Basis>("net")
	const players = leaderboard(board, roundId, basis)
	const isTied = (place: number) => players.filter((player) => player.place === place).length > 1
	return (
		<>
			<Choices label="Rank by" options={BASES} value={basis} onChange={setBasis} />
			<table className="w-full">
				<caption className="caption-bottom pt-3 text-left text-muted-foreground">
					{basis === "points"
						? "Stableford points, using full handicaps."
						: `Strokes against par${basis === "net" ? ", using full handicaps" : ""}. E is even.`}
				</caption>
				<thead>
					<tr className="border-b-2 border-foreground text-left">
						<th className="py-2 pr-3">
							<span aria-hidden>#</span>
							<span className="sr-only">Place</span>
						</th>
						<th className="py-2">Player</th>
						<th className="py-2 pl-3 text-right">{basis === "points" ? "Points" : "Score"}</th>
					</tr>
				</thead>
				<tbody>
					{players.map((player) => (
						<tr key={player.id} className="border-b">
							<td className="py-2 pr-3 font-bold whitespace-nowrap">
								{player.place === null ? "–" : `${isTied(player.place) ? "T" : ""}${player.place}`}
							</td>
							<th scope="row" className="py-2 text-left">
								<span className="block leading-tight font-semibold break-words">
									{player.name}
									{player.id === playerId && " (you)"}
								</span>
								<span className="block leading-tight font-normal text-muted-foreground">
									{progress(player, basis)}
								</span>
							</th>
							<td className="py-2 pl-3 text-right text-3xl font-bold whitespace-nowrap">
								{player.score === null
									? "–"
									: basis === "points"
										? player.score
										: toPar(player.score)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</>
	)
}

/** How far a player has got, and why they have no score if the reason isn't clear. */
function progress(
	{ thru, scores, handicap }: ReturnType<typeof leaderboard>[number],
	basis: Basis,
): string {
	if (thru === 0) return "Not started"
	const parts = [thru === 18 ? "Finished" : `Thru ${thru}`]
	if (basis !== "gross" && handicap === null) parts.push("No handicap")
	else if (basis !== "points" && scores.some(({ value }) => value === "pickup")) {
		parts.push("Picked up a hole")
	}
	return parts.join(" · ")
}

const toPar = (score: number) => (score === 0 ? "E" : score > 0 ? `+${score}` : score)
