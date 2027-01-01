import { type ReactNode, useCallback, useEffect, useState } from "react"
import { useParams } from "react-router"

import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { api, type Course, errorMessage, OFFLINE_MESSAGE } from "@/lib/api"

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
