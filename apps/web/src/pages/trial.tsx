import { useEffect, useState } from "react"

import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import {
	clearScores,
	type HoleValue,
	loadScores,
	saveScore,
	type TrialScore,
} from "@/lib/trial-scores"
import { cn } from "@/lib/utils"

const HOLES = Array.from({ length: 18 }, (_, index) => index + 1)
const VALUES: HoleValue[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "X"]

/**
 * A temporary page for testing on real phones that scores survive without a connection. Real score
 * entry replaces it.
 */
export function TrialPage() {
	const [scores, setScores] = useState<TrialScore[]>()
	const [hole, setHole] = useState(1)
	const [error, setError] = useState<string>()

	useEffect(() => {
		loadScores().then(
			(saved) => {
				setScores(saved)
				setHole(HOLES.find((hole) => !saved.some((score) => score.hole === hole)) ?? 18)
			},
			() => setError("This browser won't let us read saved scores."),
		)
	}, [])

	/** Shows what the browser stored, never what was only typed. */
	async function store(change: Promise<void>): Promise<boolean> {
		setError(undefined)
		try {
			await change
			setScores(await loadScores())
			return true
		} catch {
			setError("That change wasn't saved on this device. Try again.")
			return false
		}
	}

	async function enter(value: HoleValue | undefined) {
		if ((await store(saveScore(hole, value))) && value !== undefined) {
			setHole(Math.min(hole + 1, 18))
		}
	}

	function startOver() {
		if (window.confirm("Delete all the scores on this page?")) {
			void store(clearScores()).then((cleared) => cleared && setHole(1))
		}
	}

	const valueOf = (hole: number) => scores?.find((score) => score.hole === hole)?.value
	const lastSaved = scores?.length
		? new Date(Math.max(...scores.map(({ savedAt }) => savedAt.getTime())))
		: undefined

	return (
		<div className="flex max-w-md flex-col gap-5">
			<h1 className="text-2xl font-bold text-primary">Offline scoring trial</h1>
			<DeviceStatus />
			<FormError message={error} />
			{scores && (
				<>
					<p role="status" className="text-lg font-semibold">
						{scores.length} of 18 holes saved on this device
						{lastSaved && `, last at ${lastSaved.toLocaleTimeString()}`}
					</p>
					<div className="grid grid-cols-[repeat(auto-fill,minmax(calc(3rem*var(--text-scale)),1fr))] gap-2">
						{HOLES.map((number) => (
							<button
								key={number}
								type="button"
								aria-label={`Hole ${number}, ${valueOf(number) ?? "no score"}`}
								aria-pressed={number === hole}
								onClick={() => setHole(number)}
								className={cn(
									"flex flex-col items-center rounded-md border border-foreground bg-card py-1",
									number === hole && "bg-primary text-primary-foreground",
								)}
							>
								<span className="text-sm">{number}</span>
								<span className="text-2xl font-bold">{valueOf(number) ?? "–"}</span>
							</button>
						))}
					</div>
					<h2 className="text-xl font-bold">Hole {hole}</h2>
					<div className="grid grid-cols-4 gap-2">
						{VALUES.map((value) => (
							<Button
								key={value}
								variant="outline"
								className="h-14 border-foreground dark:border-foreground text-3xl font-bold"
								onClick={() => void enter(value)}
							>
								{value}
							</Button>
						))}
						<Button
							variant="outline"
							className="h-14 border-foreground dark:border-foreground"
							onClick={() => void enter(undefined)}
						>
							Clear
						</Button>
					</div>
					<Button variant="link" className="self-start px-0" onClick={startOver}>
						Start over
					</Button>
				</>
			)}
		</div>
	)
}

/** What decides whether scores survive on this device, to note with the result of each test. */
function DeviceStatus() {
	const [ready, setReady] = useState(false)
	const [persisted, setPersisted] = useState<boolean>()

	useEffect(() => {
		// An active service worker has already stored every file the website needs.
		void navigator.serviceWorker?.ready.then(() => setReady(true))
		void navigator.storage?.persist().then(setPersisted, () => setPersisted(false))
	}, [])

	const fromHomeScreen = window.matchMedia("(display-mode: standalone)").matches

	return (
		<ul className="flex flex-col gap-1">
			<li>
				{ready ? (
					<strong>Ready to use offline</strong>
				) : (
					"Stay connected. Still downloading what this page needs."
				)}
			</li>
			<li>Opened from: {fromHomeScreen ? "home screen" : "browser"}</li>
			<li>Protected from automatic cleanup: {persisted ? "yes" : "no"}</li>
		</ul>
	)
}
