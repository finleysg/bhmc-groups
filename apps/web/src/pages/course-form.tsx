import { type ReactNode, type SubmitEvent, useState } from "react"
import { flushSync } from "react-dom"
import { Link, useNavigate } from "react-router"

import { Field } from "@/components/field"
import { FormError } from "@/components/form-message"
import { CourseLoader, Loader } from "@/components/loader"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, type Course, errorMessage, type GroupSummary } from "@/lib/api"
import {
	formatPar,
	parseCourseRating,
	parseSlope,
	parseStrokeIndex,
	strokeIndexError,
	TIME_ZONES,
} from "@/lib/course-format"
import { useRequest } from "@/lib/use-request"

const PARS = [3, 4, 5, 6]
// The same limits as the API.
const MAX_TEES = 20
const MAX_RATING_SETS = 4

// What is typed so far. The keys identify tees and ratings, because their names can change.

interface RatingSetDraft {
	key: string
	name: string
	courseRating: string
	slope: string
	holes: { par: number; strokeIndex: string }[]
}

interface TeeDraft {
	key: string
	name: string
	ratingSets: RatingSetDraft[]
}

let lastKey = 0
const newKey = () => `draft-${++lastKey}`

const newRatingSet = (name: string, holes: RatingSetDraft["holes"]): RatingSetDraft => ({
	key: newKey(),
	name,
	courseRating: "",
	slope: "",
	holes,
})

const newTee = (ratingSets: RatingSetDraft[]): TeeDraft => ({ key: newKey(), name: "", ratingSets })

const blankHoles = () => Array.from({ length: 18 }, () => ({ par: 4, strokeIndex: "" }))

const toDrafts = (course: Course): TeeDraft[] =>
	course.tees.map((tee) => ({
		key: newKey(),
		name: tee.name,
		ratingSets: tee.ratingSets.map((set) => ({
			key: newKey(),
			name: set.name,
			courseRating: set.courseRating.toFixed(1),
			slope: String(set.slope),
			holes: set.holes.map(({ par, strokeIndex }) => ({ par, strokeIndex: String(strokeIndex) })),
		})),
	}))

/** What to send to the API. Undefined while something isn't filled in correctly. */
function toTees(drafts: TeeDraft[]): Course["tees"] | undefined {
	const tees: Course["tees"] = []
	for (const tee of drafts) {
		if (nameError(tee, drafts)) return undefined
		const ratingSets: Course["tees"][number]["ratingSets"] = []
		for (const set of tee.ratingSets) {
			const courseRating = parseCourseRating(set.courseRating)
			const slope = parseSlope(set.slope)
			const holes = set.holes.map(({ par, strokeIndex }) => ({
				par,
				strokeIndex: parseStrokeIndex(strokeIndex)!,
			}))
			if (
				nameError(set, tee.ratingSets) ||
				courseRating === undefined ||
				slope === undefined ||
				strokeIndexError(set.holes.map(({ strokeIndex }) => strokeIndex))
			) {
				return undefined
			}
			ratingSets.push({ name: set.name, courseRating, slope, holes })
		}
		tees.push({ name: tee.name, ratingSets })
	}
	return tees
}

/** What is wrong with the name of a tee or rating, which has to differ from the others beside it. */
function nameError(item: { name: string }, all: { name: string }[]): string | undefined {
	const normalize = ({ name }: { name: string }) => name.trim().replace(/\s+/g, " ").toLowerCase()
	const name = normalize(item)
	if (!name) return "Enter a name."
	if (all.some((other) => other !== item && normalize(other) === name)) {
		return "That name is already used. Choose a different one."
	}
}

const replace = <T,>(all: T[], old: T, item: T) =>
	all.map((other) => (other === old ? item : other))
const without = <T,>(all: T[], item: T) => all.filter((other) => other !== item)

const loadGroups = () => api.GET("/api/groups")

export function NewCoursePage() {
	return <NewCourse title="Add a course" />
}

export function CopyCoursePage() {
	return (
		<CourseLoader>
			{(course) => <NewCourse title={`Copy ${course.name}`} original={course} />}
		</CourseLoader>
	)
}

function NewCourse({ title, original }: { title: string; original?: Course }) {
	return (
		<Loader load={loadGroups}>
			{(groups) =>
				groups.length > 0 ? (
					<CourseForm title={title} course={original} groups={groups} />
				) : (
					<p>
						A course belongs to a group, so first{" "}
						<Link to="/" className="font-medium text-primary underline">
							join or create one
						</Link>
						.
					</p>
				)
			}
		</Loader>
	)
}

export function EditCoursePage() {
	return (
		<CourseLoader>
			{(course) => <CourseForm title={`Edit ${course.name}`} course={course} />}
		</CourseLoader>
	)
}

/** With `groups`, this adds a new course to one of them, starting from `course` if there is one. */
function CourseForm({
	title,
	course,
	groups,
}: {
	title: string
	course?: Course
	groups?: GroupSummary[]
}) {
	const navigate = useNavigate()
	const [name, setName] = useState(course?.name ?? "")
	const [city, setCity] = useState(course?.city ?? "")
	const [state, setState] = useState(course?.state ?? "")
	const [timeZone, setTimeZone] = useState(
		() => course?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
	)
	const [groupId, setGroupId] = useState(groups?.length === 1 ? groups[0].id : "")
	const [tees, setTees] = useState(() =>
		course ? toDrafts(course) : [newTee([newRatingSet("Men", blankHoles())])],
	)
	const [showErrors, setShowErrors] = useState(false)
	const { busy, error, run } = useRequest()

	const knownZone = timeZone in TIME_ZONES ? (timeZone as Course["timeZone"]) : undefined

	// Names only have to differ within a group. Open groups all have different names themselves.
	const target = groups?.find(({ id }) => id === groupId)
	const copiesIntoSameGroup = !!target && target.name === course?.groupName
	const validState = /^[A-Z]{2}$/.test(state)

	async function save(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault()
		const form = event.currentTarget
		const definition = toTees(tees)
		if (
			!name.trim() ||
			!city.trim() ||
			!validState ||
			!knownZone ||
			(groups && !groupId) ||
			!definition
		) {
			flushSync(() => setShowErrors(true))
			// It may be far above the button on a phone.
			form.querySelector("[role=alert]")?.scrollIntoView({ block: "center" })
			return
		}
		await run(async () => {
			const body = { name, city, state, timeZone: knownZone, tees: definition }
			const { data, error } = groups
				? await api.POST("/api/courses", { body: { ...body, groupId } })
				: await api.PUT("/api/courses/{courseId}", {
						params: { path: { courseId: course!.id } },
						body: { ...body, version: course!.version },
					})
			if (!data) return errorMessage(error)
			await navigate(`/courses/${data.id}`, { replace: true })
		})
	}

	function addTee() {
		// Most tees share their hole handicaps, so start from the last one's.
		const { ratingSets } = tees[tees.length - 1]
		setTees([...tees, newTee(ratingSets.map(({ name, holes }) => newRatingSet(name, holes)))])
	}

	return (
		<form
			className="flex max-w-md flex-col gap-4"
			noValidate
			onSubmit={(event) => void save(event)}
		>
			<h1 className="text-2xl font-bold break-words text-primary">{title}</h1>
			<Card>
				<CardContent className="flex flex-col gap-4">
					<Field
						id="course-name"
						label="Course name"
						hint={
							copiesIntoSameGroup &&
							`A copy in the same group needs a different name from "${course.name}".`
						}
						maxLength={60}
						autoComplete="off"
						value={name}
						onValueChange={setName}
						error={showErrors && !name.trim() ? "Enter a name for the course." : undefined}
					/>
					<div className="grid grid-cols-[1fr_6rem] items-start gap-4">
						<Field
							id="city"
							label="City"
							maxLength={60}
							autoComplete="off"
							value={city}
							onValueChange={setCity}
							error={showErrors && !city.trim() ? "Enter the course's city." : undefined}
						/>
						<Field
							id="state"
							label="State"
							maxLength={2}
							autoComplete="off"
							autoCapitalize="characters"
							value={state}
							onValueChange={(value) => setState(value.toUpperCase())}
							error={showErrors && !validState ? "Two letters, such as MN." : undefined}
						/>
					</div>
					<SelectField
						id="time-zone"
						label="Time zone"
						value={knownZone ?? ""}
						onValueChange={setTimeZone}
						error={showErrors && !knownZone ? "Choose the course's time zone." : undefined}
					>
						<option value="">Choose a time zone</option>
						{Object.entries(TIME_ZONES).map(([zone, label]) => (
							<option key={zone} value={zone}>
								{label}
							</option>
						))}
					</SelectField>
					{groups && (
						<SelectField
							id="group"
							label="Group"
							hint="Its members can change the course. Everyone else can only see and copy it."
							value={groupId}
							onValueChange={setGroupId}
							error={showErrors && !groupId ? "Choose a group." : undefined}
						>
							<option value="">Choose a group</option>
							{groups.map(({ id, name }) => (
								<option key={id} value={id}>
									{name}
								</option>
							))}
						</SelectField>
					)}
				</CardContent>
			</Card>
			{tees.map((tee, i) => (
				<TeeCard
					key={tee.key}
					title={tee.name.trim() || `Tee ${i + 1}`}
					tee={tee}
					// Only what was just added needs its holes checked against the scorecard.
					openHoles={!course && i === 0}
					nameError={showErrors ? nameError(tee, tees) : undefined}
					showErrors={showErrors}
					onChange={(next) => setTees(replace(tees, tee, next))}
					onRemove={tees.length > 1 ? () => setTees(without(tees, tee)) : undefined}
				/>
			))}
			{tees.length < MAX_TEES && (
				<Button type="button" size="lg" variant="outline" className="self-start" onClick={addTee}>
					Add another tee
				</Button>
			)}
			<FormError message={error} />
			<div className="flex flex-wrap gap-2">
				<Button type="submit" size="lg" disabled={busy}>
					{busy ? "Saving…" : "Save course"}
				</Button>
				<Button asChild size="lg" variant="outline">
					<Link to={course ? `/courses/${course.id}` : "/courses"}>Cancel</Link>
				</Button>
			</div>
		</form>
	)
}

function TeeCard({
	title,
	tee,
	openHoles,
	nameError: teeNameError,
	showErrors,
	onChange,
	onRemove,
}: {
	title: string
	tee: TeeDraft
	openHoles: boolean
	nameError?: string
	showErrors: boolean
	onChange: (tee: TeeDraft) => void
	onRemove?: () => void
}) {
	const { ratingSets } = tee
	const setRatingSets = (ratingSets: RatingSetDraft[]) => onChange({ ...tee, ratingSets })

	return (
		<Card role="group" aria-label={title}>
			<CardContent className="flex flex-col gap-4">
				<Field
					id={`${tee.key}-name`}
					label="Tee name"
					hint="Such as Blue or Forward."
					maxLength={30}
					autoComplete="off"
					value={tee.name}
					onValueChange={(name) => onChange({ ...tee, name })}
					error={teeNameError}
				/>
				{ratingSets.map((set, i) => (
					<RatingSetFields
						key={set.key}
						set={set}
						openHoles={openHoles && i === 0}
						nameError={showErrors ? nameError(set, ratingSets) : undefined}
						showErrors={showErrors}
						onChange={(next) => setRatingSets(replace(ratingSets, set, next))}
						onRemove={
							ratingSets.length > 1 ? () => setRatingSets(without(ratingSets, set)) : undefined
						}
					/>
				))}
				<div className="flex flex-wrap gap-2">
					{ratingSets.length < MAX_RATING_SETS && (
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								const { holes } = ratingSets[ratingSets.length - 1]
								const name = ratingSets.length === 1 ? "Women" : ""
								setRatingSets([...ratingSets, newRatingSet(name, holes)])
							}}
						>
							Add a rating
						</Button>
					)}
					{onRemove && (
						<Button
							type="button"
							variant="outline"
							onClick={() => window.confirm(`Remove ${title}?`) && onRemove()}
						>
							Remove tee
						</Button>
					)}
				</div>
			</CardContent>
		</Card>
	)
}

function RatingSetFields({
	set,
	openHoles,
	nameError,
	showErrors,
	onChange,
	onRemove,
}: {
	set: RatingSetDraft
	openHoles: boolean
	nameError?: string
	showErrors: boolean
	onChange: (set: RatingSetDraft) => void
	onRemove?: () => void
}) {
	const { key, holes } = set
	const holesError = showErrors
		? strokeIndexError(holes.map(({ strokeIndex }) => strokeIndex))
		: undefined

	function setHole(index: number, change: Partial<(typeof holes)[number]>) {
		onChange({
			...set,
			holes: holes.map((hole, i) => (i === index ? { ...hole, ...change } : hole)),
		})
	}

	return (
		<div
			role="group"
			aria-label={`${set.name.trim() || "New"} rating`}
			className="flex flex-col gap-4 border-t pt-4"
		>
			<Field
				id={`${key}-name`}
				label="Rated for"
				maxLength={30}
				autoComplete="off"
				value={set.name}
				onValueChange={(name) => onChange({ ...set, name })}
				error={nameError}
			/>
			<div className="grid grid-cols-2 items-start gap-4">
				<Field
					id={`${key}-rating`}
					label="Course rating"
					inputMode="decimal"
					autoComplete="off"
					value={set.courseRating}
					onValueChange={(courseRating) => onChange({ ...set, courseRating })}
					error={
						showErrors && parseCourseRating(set.courseRating) === undefined
							? "Enter a rating from 40 to 90, such as 71.3."
							: undefined
					}
				/>
				<Field
					id={`${key}-slope`}
					label="Slope"
					inputMode="numeric"
					autoComplete="off"
					value={set.slope}
					onValueChange={(slope) => onChange({ ...set, slope })}
					error={
						showErrors && parseSlope(set.slope) === undefined
							? "Enter a slope from 55 to 155."
							: undefined
					}
				/>
			</div>
			{/* Outside the list of holes, because that may be closed. */}
			<FormError message={holesError} />
			<details open={openHoles}>
				<summary className="cursor-pointer py-2 text-sm font-medium text-primary">
					Holes: {formatPar(holes).toLowerCase()}
				</summary>
				<div className="flex items-end justify-between gap-2 py-1 text-sm" aria-hidden="true">
					<span>Hole and par</span>
					<span>Handicap</span>
				</div>
				{holes.map(({ par, strokeIndex }, i) => (
					<div
						key={i}
						role="group"
						aria-label={`Hole ${i + 1}`}
						className="flex items-center justify-between gap-2 border-t py-1.5"
					>
						<span className="w-6 shrink-0 font-semibold" aria-hidden="true">
							{i + 1}
						</span>
						<div className="flex gap-1">
							{PARS.map((value) => (
								<label
									key={value}
									className="relative flex size-10 cursor-pointer items-center justify-center rounded-md border border-input has-checked:border-primary has-checked:bg-primary has-checked:font-bold has-checked:text-primary-foreground has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
								>
									<input
										type="radio"
										className="sr-only"
										name={`${key}-par-${i}`}
										aria-label={`Par ${value}`}
										checked={par === value}
										onChange={() => setHole(i, { par: value })}
									/>
									{value}
								</label>
							))}
						</div>
						<Input
							aria-label="Handicap"
							className="h-10 w-16 text-center"
							inputMode="numeric"
							autoComplete="off"
							maxLength={2}
							value={strokeIndex}
							onChange={(event) => setHole(i, { strokeIndex: event.target.value })}
						/>
					</div>
				))}
			</details>
			{onRemove && (
				<Button
					type="button"
					variant="outline"
					className="self-start"
					onClick={() => window.confirm("Remove this rating?") && onRemove()}
				>
					Remove rating
				</Button>
			)}
		</div>
	)
}

function SelectField({
	id,
	label,
	hint,
	error,
	value,
	onValueChange,
	children,
}: {
	id: string
	label: string
	hint?: string
	error?: string
	value: string
	onValueChange: (value: string) => void
	children: ReactNode
}) {
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>{label}</Label>
			<select
				id={id}
				aria-invalid={!!error}
				aria-describedby={`${id}-hint ${id}-error`}
				value={value}
				onChange={(event) => onValueChange(event.target.value)}
				className="h-10 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
			>
				{children}
			</select>
			{hint && (
				<p id={`${id}-hint`} className="text-sm text-muted-foreground">
					{hint}
				</p>
			)}
			<FormError id={`${id}-error`} message={error} />
		</div>
	)
}
