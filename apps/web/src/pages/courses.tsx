import { Link } from "react-router"

import { CourseLoader, Loader } from "@/components/loader"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api, type Course } from "@/lib/api"
import { formatPar, TIME_ZONES } from "@/lib/course-format"

const loadCourses = () => api.GET("/api/courses")

export function CoursesPage() {
	return (
		<div className="flex max-w-md flex-col gap-4">
			<h1 className="text-2xl font-bold text-primary">Courses</h1>
			<Loader load={loadCourses}>
				{(courses) => (
					<>
						<Button asChild size="lg" className="self-start">
							<Link to="/courses/new">Add a course</Link>
						</Button>
						{courses.length === 0 && <p>Nobody has added a course yet.</p>}
						<ul className="flex flex-col gap-2">
							{courses.map(({ id, name, city, state, groupName }) => (
								<li key={id}>
									<Link
										to={`/courses/${id}`}
										className="flex flex-col rounded-xl border bg-card p-4 shadow-xs hover:bg-accent"
									>
										<span className="font-semibold break-words">{name}</span>
										{/* Courses from before these were asked for don't have them. */}
										{city && (
											<span className="text-sm break-words text-muted-foreground">
												{city}, {state}
											</span>
										)}
										{groupName && (
											<span className="text-sm break-words text-muted-foreground">
												Added by {groupName}
											</span>
										)}
									</Link>
								</li>
							))}
						</ul>
					</>
				)}
			</Loader>
		</div>
	)
}

export function CoursePage() {
	return <CourseLoader>{(course) => <CourseDetails course={course} />}</CourseLoader>
}

function CourseDetails({ course }: { course: Course }) {
	return (
		<div className="flex max-w-md flex-col gap-4">
			<h1 className="text-2xl font-bold break-words text-primary">{course.name}</h1>
			<p className="text-sm break-words">
				{course.city && `${course.city}, ${course.state}. `}
				{TIME_ZONES[course.timeZone]} time.{" "}
				{course.groupName
					? `Members of ${course.groupName} can change this course.`
					: "Another group added this course. To change it, make a copy for your group."}
			</p>
			<div className="flex flex-wrap gap-2">
				{course.groupName && (
					<Button asChild size="lg">
						<Link to={`/courses/${course.id}/edit`}>Edit</Link>
					</Button>
				)}
				<Button asChild size="lg" variant="outline">
					<Link to={`/courses/${course.id}/copy`}>Copy</Link>
				</Button>
			</div>
			{course.tees.map((tee) => (
				<Card key={tee.name}>
					<CardHeader>
						<CardTitle>
							<h2 className="leading-snug break-words">{tee.name}</h2>
						</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-col gap-4">
						{tee.ratingSets.map(({ name, courseRating, slope, holes }) => (
							<section key={name} aria-label={`${tee.name}, ${name}`}>
								<h3 className="font-semibold break-words">{name}</h3>
								<p className="text-sm">
									Rating {courseRating.toFixed(1)} · Slope {slope}
								</p>
								<details>
									<summary className="cursor-pointer py-2 text-sm font-medium text-primary">
										{formatPar(holes)}
									</summary>
									<table className="w-full text-center">
										<thead className="text-sm">
											<tr className="border-b">
												<th scope="col">Hole</th>
												<th scope="col">Par</th>
												<th scope="col">Handicap</th>
											</tr>
										</thead>
										<tbody>
											{holes.map(({ par, strokeIndex }, i) => (
												<tr key={i} className="border-b last:border-0">
													<th scope="row" className="py-1">
														{i + 1}
													</th>
													<td>{par}</td>
													<td>{strokeIndex}</td>
												</tr>
											))}
										</tbody>
									</table>
								</details>
							</section>
						))}
					</CardContent>
				</Card>
			))}
		</div>
	)
}
