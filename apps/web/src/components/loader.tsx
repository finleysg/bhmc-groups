import { type ReactNode, useCallback, useEffect, useState } from "react"
import { Link, useParams } from "react-router"

import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { api, type Course, errorMessage, type GroupSummary, OFFLINE_MESSAGE } from "@/lib/api"

type Loaded<T> = { data?: T; failure?: string }

async function request<T>(
	load: () => Promise<{ data?: T; error?: { message?: string } }>,
): Promise<Loaded<T>> {
	try {
		const { data, error } = await load()
		return data ? { data } : { failure: errorMessage(error) }
	} catch {
		return { failure: OFFLINE_MESSAGE }
	}
}

/** Loads something, then shows it. Loads again whenever it gets a different `load` function. */
export function Loader<T>({
	load,
	children,
}: {
	load: () => Promise<{ data?: T; error?: { message?: string } }>
	children: (data: T) => ReactNode
}) {
	const [loaded, setLoaded] = useState<Loaded<T>>({})

	useEffect(() => {
		void request(load).then(setLoaded)
	}, [load])

	if (loaded.data) return children(loaded.data)
	if (!loaded.failure) return <p role="status">Loading…</p>
	return (
		<div className="flex flex-col items-start gap-4">
			<FormError message={loaded.failure} />
			<Button onClick={() => void request(load).then(setLoaded)}>Try again</Button>
		</div>
	)
}

const loadGroups = () => api.GET("/api/groups")

/** Loads the player's groups, for pages that are no use without one. */
export function GroupsLoader({ children }: { children: (groups: GroupSummary[]) => ReactNode }) {
	return (
		<Loader load={loadGroups}>
			{(groups) =>
				groups.length > 0 ? (
					children(groups)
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

/** Loads the course in the page's address. */
export function CourseLoader({ children }: { children: (course: Course) => ReactNode }) {
	const { courseId } = useParams() as { courseId: string }
	const load = useCallback(
		() => api.GET("/api/courses/{courseId}", { params: { path: { courseId } } }),
		[courseId],
	)
	// The key starts over for another course, so the last one never shows under the new address.
	return (
		<Loader key={courseId} load={load}>
			{children}
		</Loader>
	)
}
