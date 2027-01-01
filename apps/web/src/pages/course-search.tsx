import { type SubmitEvent, useState } from "react"
import { Link } from "react-router"

import { Field } from "@/components/field"
import { GroupsLoader } from "@/components/loader"
import { Button } from "@/components/ui/button"
import { api, type DirectorySearch, errorMessage } from "@/lib/api"
import { useRequest } from "@/lib/use-request"

// Kept while the site is open, so that going back to the results doesn't use another search. The
// outside directory allows only a few a day.
let lastSearch: { query: string; result: DirectorySearch } | undefined

/** Asks for a group before searching, because a search can use one of the directory's requests. */
export function CourseSearchPage() {
	return (
		<div className="flex max-w-md flex-col gap-4">
			<h1 className="text-2xl font-bold text-primary">Add a course</h1>
			<GroupsLoader>{() => <CourseSearch />}</GroupsLoader>
		</div>
	)
}

function CourseSearch() {
	const [query, setQuery] = useState(lastSearch?.query ?? "")
	const [search, setSearch] = useState(lastSearch)
	const { busy, error, run } = useRequest()

	async function find(query: string, more: boolean) {
		await run(async () => {
			const { data, error } = await api.GET("/api/course-directory", {
				params: { query: more ? { query, more } : { query } },
			})
			if (!data) return errorMessage(error)
			lastSearch = { query, result: data }
			setSearch(lastSearch)
		})
	}

	function submit(event: SubmitEvent) {
		event.preventDefault()
		void find(query, false)
	}

	return (
		<>
			<form className="flex flex-col gap-4" noValidate onSubmit={submit}>
				<Field
					id="course-query"
					label="Course, club, or city"
					type="search"
					autoComplete="off"
					maxLength={100}
					value={query}
					onValueChange={setQuery}
					error={error}
				/>
				<Button type="submit" size="lg" className="self-start" disabled={busy}>
					{busy ? "Searching…" : "Search"}
				</Button>
			</form>
			{search && (
				<section aria-label="Results" className="flex flex-col gap-3">
					<p role="status" className="text-sm break-words">
						{search.result.courses.length === 0
							? `No courses found for "${search.query}".`
							: `Courses found for "${search.query}". Choose one to check and save.`}
					</p>
					<ul className="flex flex-col gap-2">
						{search.result.courses.map(({ id, name, city, state, updatedAt }) => (
							<li key={id}>
								<Link
									to={`/courses/new/${id}?${new URLSearchParams({ updatedAt })}`}
									className="flex flex-col rounded-xl border bg-card p-4 shadow-xs hover:bg-accent"
								>
									<span className="font-semibold break-words">{name}</span>
									<span className="text-sm break-words text-muted-foreground">
										{[city, state].filter(Boolean).join(", ")}
									</span>
								</Link>
							</li>
						))}
					</ul>
					{search.result.hasMore && (
						<div className="flex flex-wrap items-center gap-3">
							<p className="text-sm">Not listed?</p>
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => void find(search.query, true)}
							>
								More
							</Button>
						</div>
					)}
				</section>
			)}
			<p className="text-sm">
				Can't find it?{" "}
				<Link to="/courses/new/manual" className="font-medium text-primary underline">
					Enter it yourself
				</Link>
			</p>
		</>
	)
}
