import { type SubmitEvent, useCallback, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { Loader } from "@/components/loader"
import { SelectField } from "@/components/select-field"
import { TeeSelect } from "@/components/tee-select"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
	api,
	type CourseSummary,
	errorMessage,
	type Game,
	type Round,
	type TeeChoice,
} from "@/lib/api"
import { toTimeInput } from "@/lib/game-format"
import { useRequest } from "@/lib/use-request"

const loadCourses = () => api.GET("/api/courses")

export function NewGamePage() {
	const { groupId } = useParams() as { groupId: string }
	return (
		<Loader load={loadCourses}>
			{(courses) =>
				courses.length > 0 ? (
					<GameForm groupId={groupId} courses={courses} />
				) : (
					<p>
						A game needs a course, so first{" "}
						<Link to="/courses/new" className="font-medium text-primary underline">
							add one
						</Link>
						.
					</p>
				)
			}
		</Loader>
	)
}

export function EditGamePage() {
	const { groupId, gameId } = useParams() as { groupId: string; gameId: string }
	const load = useCallback(
		() =>
			api.GET("/api/groups/{groupId}/games/{gameId}", { params: { path: { groupId, gameId } } }),
		[groupId, gameId],
	)
	return (
		<Loader key={gameId} load={load}>
			{(game) => (
				<Loader load={loadCourses}>
					{(courses) => <GameForm groupId={groupId} courses={courses} game={game} />}
				</Loader>
			)}
		</Loader>
	)
}

/** Sets up a new game, or changes `game`. */
function GameForm({
	groupId,
	courses,
	game,
}: {
	groupId: string
	courses: CourseSummary[]
	game?: Game
}) {
	const navigate = useNavigate()
	const round = game?.rounds[0]
	const [courseId, setCourseId] = useState(round?.courseId ?? "")
	const [refreshCourse, setRefreshCourse] = useState(false)
	const [startsAt, setStartsAt] = useState(round ? toTimeInput(round.startsAt, round.timeZone) : "")
	const [limit, setLimit] = useState(String(round?.playerLimit ?? ""))
	const [deadline, setDeadline] = useState(
		round?.signupDeadline ? toTimeInput(round.signupDeadline, round.timeZone) : "",
	)
	const [referenceTee, setReferenceTee] = useState<TeeChoice | null>(round?.referenceTee ?? null)
	const [teamSize, setTeamSize] = useState<Round["teamSize"]>(round?.teamSize ?? 1)
	const [showErrors, setShowErrors] = useState(false)
	const { busy, error, run } = useRequest()

	const keepsCourse = courseId === round?.courseId
	const gamePath = `/groups/${groupId}`
	const playerLimit = limit.trim() ? Number(limit) : null
	const limitError =
		playerLimit !== null &&
		!(Number.isInteger(playerLimit) && playerLimit >= 2 && playerLimit <= 200)
			? "Enter a limit from 2 to 200, or leave it empty."
			: undefined

	async function save(event: SubmitEvent) {
		event.preventDefault()
		setShowErrors(true)
		if (!courseId || !startsAt || !referenceTee || limitError) return
		await run(async () => {
			const body = {
				courseId,
				startsAt,
				playerLimit,
				signupDeadline: deadline || null,
				referenceTee,
				teamSize,
			}
			const { data, error } = game
				? await api.PUT("/api/groups/{groupId}/games/{gameId}", {
						params: { path: { groupId, gameId: game.id } },
						body: { ...body, refreshCourse: keepsCourse && refreshCourse, version: game.version },
					})
				: await api.POST("/api/groups/{groupId}/games", { params: { path: { groupId } }, body })
			if (!data) return errorMessage(error)
			await navigate(`${gamePath}/games/${data.id}`, { replace: true })
		})
	}

	const teeProps = {
		value: referenceTee,
		onValueChange: setReferenceTee,
		error: showErrors && !referenceTee ? "Choose a reference tee." : undefined,
	}
	return (
		<form
			className="flex max-w-md flex-col gap-4"
			noValidate
			onSubmit={(event) => void save(event)}
		>
			<h1 className="text-2xl font-bold break-words text-primary">
				{game ? `Change ${game.name}` : "Create a game"}
			</h1>
			{!game && <p className="text-sm">The game is named after its course and date.</p>}
			<Card>
				<CardContent className="flex flex-col gap-5">
					<SelectField
						id="course"
						label="Course"
						value={courseId}
						onValueChange={setCourseId}
						error={showErrors && !courseId ? "Choose a course." : undefined}
					>
						<option value="">Choose a course</option>
						{courses.map(({ id, name, city, state, groupName }) => (
							<option key={id} value={id}>
								{[name, city && `${city}, ${state}`, groupName].filter(Boolean).join(" · ")}
							</option>
						))}
					</SelectField>
					{round && keepsCourse && (
						<Label className="items-start py-1 leading-snug">
							<Checkbox
								checked={refreshCourse}
								onCheckedChange={(checked) => setRefreshCourse(checked === true)}
							/>
							Use the course as it is now, with any changes made since this game was set up
						</Label>
					)}
					{round && keepsCourse && !refreshCourse ? (
						<ReferenceTee tees={round.tees} {...teeProps} />
					) : (
						courseId && <LoadedReferenceTee key={courseId} courseId={courseId} {...teeProps} />
					)}
					<Field
						id="starts-at"
						label="Date and first tee time"
						hint="In the course's local time."
						type="datetime-local"
						value={startsAt}
						onValueChange={setStartsAt}
						error={showErrors && !startsAt ? "Choose the date and first tee time." : undefined}
					/>
					<SelectField
						id="team-size"
						label="Teams"
						hint="Teams play together, in one pairing."
						value={String(teamSize)}
						onValueChange={(value) => setTeamSize(Number(value) as Round["teamSize"])}
					>
						<option value="1">No teams</option>
						<option value="2">Teams of two</option>
						<option value="4">Teams of four</option>
					</SelectField>
					<Field
						id="player-limit"
						label="Player limit"
						hint="Optional. Anyone after that joins a waitlist."
						inputMode="numeric"
						autoComplete="off"
						value={limit}
						onValueChange={setLimit}
						error={showErrors ? limitError : undefined}
					/>
					<Field
						id="deadline"
						label="Signup deadline"
						hint="Optional. Without one, signup closes at the first tee time. Until it closes, the waitlist moves up by itself when someone drops out."
						type="datetime-local"
						value={deadline}
						onValueChange={setDeadline}
					/>
				</CardContent>
			</Card>
			<FormError message={error} />
			<div className="flex flex-wrap gap-2">
				<Button type="submit" size="lg" disabled={busy}>
					{busy ? "Saving…" : game ? "Save changes" : "Create game"}
				</Button>
				<Button asChild size="lg" variant="outline">
					<Link to={game ? `${gamePath}/games/${game.id}` : gamePath}>Cancel</Link>
				</Button>
			</div>
		</form>
	)
}

interface TeeProps {
	value: TeeChoice | null
	onValueChange: (value: TeeChoice | null) => void
	error?: string
}

function ReferenceTee(props: TeeProps & { tees: TeeChoice[] }) {
	return (
		<TeeSelect
			id="reference-tee"
			label="Reference tee"
			hint="Its hole handicaps are used when one order has to cover everyone, such as for a shared team score or a tie break. Players still choose their own tees."
			{...props}
		/>
	)
}

/** For a course that the game doesn't have a copy of yet. */
function LoadedReferenceTee({ courseId, ...props }: TeeProps & { courseId: string }) {
	const load = useCallback(
		() => api.GET("/api/courses/{courseId}", { params: { path: { courseId } } }),
		[courseId],
	)
	return (
		<Loader load={load}>
			{({ tees }) => (
				<ReferenceTee
					tees={tees.flatMap((tee) =>
						tee.ratingSets.map(({ name }) => ({ tee: tee.name, rating: name })),
					)}
					{...props}
				/>
			)}
		</Loader>
	)
}
