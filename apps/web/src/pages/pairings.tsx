import { type SubmitEvent, useCallback, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { Loader } from "@/components/loader"
import { SelectField } from "@/components/select-field"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api, type Entry, errorMessage, type Game } from "@/lib/api"
import { toTimeInput } from "@/lib/game-format"
import { formatIndex } from "@/lib/profile-format"
import { useRequest } from "@/lib/use-request"

/** A pairing being changed. */
interface Draft {
	key: string
	/** Null until it is saved. */
	id: string | null
	/** Where the course is, such as 08:10. */
	time: string
	slots: (string | null)[]
}

export function PairingsPage() {
	const { groupId, gameId } = useParams() as { groupId: string; gameId: string }
	const load = useCallback(
		() =>
			api.GET("/api/groups/{groupId}/games/{gameId}", { params: { path: { groupId, gameId } } }),
		[groupId, gameId],
	)
	return (
		<Loader key={gameId} load={load}>
			{(game) => <LoadedPairings groupId={groupId} game={game} />}
		</Loader>
	)
}

function LoadedPairings({ groupId, game: loaded }: { groupId: string; game: Game }) {
	const [game, setGame] = useState(loaded)
	const gamePath = `/groups/${groupId}/games/${game.id}`
	const props = { groupId, game, gamePath }
	return (
		<div className="flex max-w-md flex-col gap-4">
			<div>
				<Link to={gamePath} className="text-sm font-medium text-primary underline">
					{game.name}
				</Link>
				<h1 className="text-2xl font-bold text-primary">Pairings</h1>
			</div>
			{game.cancelled || !game.canManage ? (
				<p>
					{game.cancelled
						? "This game is cancelled."
						: "Only the organizer and players who are in can change the pairings."}
				</p>
			) : (
				<>
					<MakeCard {...props} onChange={setGame} />
					{/* Starts over when new pairings are made. */}
					<PairingsForm key={game.rounds[0].pairingsVersion} {...props} />
				</>
			)}
		</div>
	)
}

interface Props {
	groupId: string
	game: Game
	gamePath: string
}

const pathOf = ({ groupId, game }: Props) => ({
	path: { groupId, gameId: game.id, roundId: game.rounds[0].id },
})

function MakeCard(props: Props & { onChange: (game: Game) => void }) {
	const [round] = props.game.rounds
	const [interval, setInterval] = useState("10")
	const { busy, error, run } = useRequest()

	async function make(method: "random" | "abcd") {
		if (round.pairings.length > 0 && !window.confirm("Replace the pairings with new ones?")) return
		await run(async () => {
			const { data, error } = await api.POST(
				"/api/groups/{groupId}/games/{gameId}/rounds/{roundId}/pairings/generate",
				{
					params: pathOf(props),
					body: { method, interval: Number(interval), version: round.pairingsVersion },
				},
			)
			if (!data) return errorMessage(error)
			props.onChange(data)
		})
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Make them for me</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm">
					Puts everyone who is in into pairings of up to four, and saves them. You can change them
					afterwards.
					{round.teamSize === 4 &&
						" ABCD gives each team one player from each quarter of the field by index."}
				</p>
				<Field
					id="interval"
					label="Minutes between tee times"
					inputMode="numeric"
					autoComplete="off"
					value={interval}
					onValueChange={setInterval}
				/>
				<FormError message={error} />
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" size="lg" disabled={busy} onClick={() => void make("random")}>
						Random
					</Button>
					{round.teamSize === 4 && (
						<Button variant="outline" size="lg" disabled={busy} onClick={() => void make("abcd")}>
							ABCD
						</Button>
					)}
				</div>
			</CardContent>
		</Card>
	)
}

const EMPTY = [null, null, null, null]

function PairingsForm(props: Props) {
	const { game, gamePath } = props
	const [round] = game.rounds
	const navigate = useNavigate()
	const { busy, error, run } = useRequest()
	const [drafts, setDrafts] = useState<Draft[]>(() =>
		round.pairings.map(({ id, startsAt, slots }) => ({
			key: id,
			id,
			time: toTimeInput(startsAt, round.timeZone).slice(11),
			slots,
		})),
	)
	const players = round.entries.filter(({ status }) => status === "in")
	const unpaired = players.filter(
		({ playerId }) => !drafts.some(({ slots }) => slots.includes(playerId)),
	)

	const change = (key: string, values: Partial<Draft>) =>
		setDrafts(drafts.map((draft) => (draft.key === key ? { ...draft, ...values } : draft)))

	/** Puts a player in a slot. Whoever had it gets the slot the player came from, if any. */
	function seat(key: string, slot: number, playerId: string | null) {
		const previous = drafts.find((draft) => draft.key === key)?.slots[slot] ?? null
		setDrafts(
			drafts.map((draft) => ({
				...draft,
				slots: draft.slots.map((current, i) => {
					if (draft.key === key && i === slot) return playerId
					return playerId !== null && current === playerId ? previous : current
				}),
			})),
		)
	}

	const add = () =>
		setDrafts([
			...drafts,
			{
				key: crypto.randomUUID(),
				id: null,
				time: drafts.at(-1)?.time ?? toTimeInput(round.startsAt, round.timeZone).slice(11),
				slots: EMPTY,
			},
		])

	async function save(event: SubmitEvent) {
		event.preventDefault()
		await run(async () => {
			const { data, error } = await api.PUT(
				"/api/groups/{groupId}/games/{gameId}/rounds/{roundId}/pairings",
				{
					params: pathOf(props),
					body: {
						pairings: drafts.map(({ id, time, slots }) => ({ id, time, slots })),
						version: round.pairingsVersion,
					},
				},
			)
			if (!data) return errorMessage(error)
			await navigate(gamePath, { replace: true })
		})
	}

	return (
		<form className="flex flex-col gap-4" noValidate onSubmit={(event) => void save(event)}>
			{drafts.length > 0 && (
				<p className="text-sm">
					Choosing a player who is already in a pairing swaps the two players.
				</p>
			)}
			{drafts.map(({ key, time, slots }, i) => (
				<Card key={key} role="group" aria-label={`Pairing ${i + 1}`}>
					<CardContent className="flex flex-col gap-4">
						<Field
							id={`time-${key}`}
							label="Tee time"
							type="time"
							value={time}
							onValueChange={(time) => change(key, { time })}
						/>
						{slots.map((playerId, slot) => (
							<SelectField
								key={slot}
								id={`slot-${key}-${slot}`}
								label={
									round.teamSize === 2
										? `Team ${slot < 2 ? 1 : 2}, player ${(slot % 2) + 1}`
										: `Player ${slot + 1}`
								}
								value={playerId ?? ""}
								onValueChange={(value) => seat(key, slot, value || null)}
							>
								<option value="">Empty</option>
								{players.map((player) => (
									<option key={player.playerId} value={player.playerId}>
										{describe(player)}
									</option>
								))}
							</SelectField>
						))}
						<Button
							type="button"
							variant="outline"
							className="self-start"
							aria-label={`Remove pairing ${i + 1}`}
							onClick={() => setDrafts(drafts.filter((draft) => draft.key !== key))}
						>
							Remove
						</Button>
					</CardContent>
				</Card>
			))}
			<Button type="button" variant="outline" size="lg" className="self-start" onClick={add}>
				Add a pairing
			</Button>
			{unpaired.length > 0 && (
				<section aria-label="Not in a pairing" className="text-sm">
					<h2 className="font-semibold">Not in a pairing</h2>
					<ul>
						{unpaired.map((player) => (
							<li key={player.playerId} className="break-words">
								{describe(player)}
							</li>
						))}
					</ul>
				</section>
			)}
			<FormError message={error} />
			<div className="flex flex-wrap gap-2">
				<Button type="submit" size="lg" disabled={busy}>
					{busy ? "Saving…" : "Save pairings"}
				</Button>
				<Button asChild size="lg" variant="outline">
					<Link to={gamePath}>Cancel</Link>
				</Button>
			</div>
		</form>
	)
}

const describe = ({ name, handicapIndex }: Entry) =>
	handicapIndex === null ? name : `${name} (${formatIndex(handicapIndex)})`
