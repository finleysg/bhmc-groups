import { useEffect, useState } from "react"
import { Navigate, Route, Routes, useMatch } from "react-router"

import { FormError } from "@/components/form-message"
import { Header } from "@/components/header"
import { Sidebar } from "@/components/sidebar"
import { Button } from "@/components/ui/button"
import { api, errorMessage, OFFLINE_MESSAGE, type Profile } from "@/lib/api"
import {
	CopyCoursePage,
	EditCoursePage,
	ImportCoursePage,
	ManualCoursePage,
} from "@/pages/course-form"
import { CourseSearchPage } from "@/pages/course-search"
import { CoursePage, CoursesPage } from "@/pages/courses"
import { GamePage } from "@/pages/game"
import { EditGamePage, NewGamePage } from "@/pages/game-form"
import { GroupPage } from "@/pages/group"
import { HomePage } from "@/pages/home"
import { PairingsPage } from "@/pages/pairings"
import { ProfilePage } from "@/pages/profile"
import { ScoresPage } from "@/pages/scores"
import { SignInPage } from "@/pages/sign-in"
import { TrialPage } from "@/pages/trial"

type Account =
	| { status: "loading" }
	| { status: "failed"; message: string }
	| { status: "signed-out" }
	| { status: "signed-in"; profile: Profile }

async function loadAccount(): Promise<Account> {
	try {
		const { data, error, response } = await api.GET("/api/profile")
		if (data) return { status: "signed-in", profile: data }
		if (response.status === 401) return { status: "signed-out" }
		return { status: "failed", message: errorMessage(error) }
	} catch {
		return { status: "failed", message: OFFLINE_MESSAGE }
	}
}

export function App() {
	const [account, setAccount] = useState<Account>({ status: "loading" })
	const [signOutError, setSignOutError] = useState<string>()
	const onTrial = useMatch("/trial")

	useEffect(() => {
		void loadAccount().then(setAccount)
		// Any later request can find that the session has ended.
		const middleware = {
			onResponse({ response }: { response: Response }) {
				if (response.status === 401) setAccount({ status: "signed-out" })
			},
		}
		api.use(middleware)
		return () => api.eject(middleware)
	}, [])

	const setProfile = (profile: Profile) => setAccount({ status: "signed-in", profile })

	async function signOut() {
		setSignOutError(undefined)
		try {
			const { response } = await api.DELETE("/api/auth/session")
			if (response.ok) setAccount({ status: "signed-out" })
			else if (response.status !== 401) setSignOutError("We couldn't sign you out. Try again.")
		} catch {
			setSignOutError(OFFLINE_MESSAGE)
		}
	}

	// Without the navigation until there is somewhere to go.
	const onSignOut = account.status === "signed-in" ? () => void signOut() : undefined

	return (
		<div className="flex min-h-screen flex-col">
			<Header onSignOut={onSignOut} />
			<div className="flex flex-1">
				{onSignOut && <Sidebar onSignOut={onSignOut} />}
				<main className="min-w-0 flex-1 p-4 lg:p-6">
					<FormError message={signOutError} />
					{onTrial ? (
						// Needs no account, so it also opens without a connection.
						<TrialPage />
					) : (
						<>
							{account.status === "loading" && <p role="status">Loading…</p>}
							{account.status === "failed" && (
								<div className="flex flex-col items-start gap-4">
									<FormError message={account.message} />
									<Button onClick={() => void loadAccount().then(setAccount)}>Try again</Button>
								</div>
							)}
							{account.status === "signed-out" && <SignInPage onSignIn={setProfile} />}
							{account.status === "signed-in" && (
								<SignedInRoutes profile={account.profile} onChange={setProfile} />
							)}
						</>
					)}
				</main>
			</div>
		</div>
	)
}

function SignedInRoutes(props: { profile: Profile; onChange: (profile: Profile) => void }) {
	const profilePage = <ProfilePage {...props} />
	return (
		<Routes>
			<Route path="/profile" element={profilePage} />
			{props.profile.name ? (
				<>
					<Route path="/" element={<HomePage profile={props.profile} />} />
					<Route path="/groups/:groupId" element={<GroupPage playerId={props.profile.id} />} />
					<Route path="/groups/:groupId/games/new" element={<NewGamePage />} />
					<Route
						path="/groups/:groupId/games/:gameId"
						element={<GamePage profile={props.profile} />}
					/>
					<Route path="/groups/:groupId/games/:gameId/edit" element={<EditGamePage />} />
					<Route path="/groups/:groupId/games/:gameId/pairings" element={<PairingsPage />} />
					<Route
						path="/groups/:groupId/games/:gameId/rounds/:roundId/scores"
						element={<ScoresPage playerId={props.profile.id} />}
					/>
					<Route path="/courses" element={<CoursesPage />} />
					<Route path="/courses/new" element={<CourseSearchPage />} />
					<Route path="/courses/new/manual" element={<ManualCoursePage />} />
					<Route path="/courses/new/:directoryId" element={<ImportCoursePage />} />
					<Route path="/courses/:courseId" element={<CoursePage />} />
					<Route path="/courses/:courseId/edit" element={<EditCoursePage />} />
					<Route path="/courses/:courseId/copy" element={<CopyCoursePage />} />
					<Route path="*" element={<Navigate to="/" replace />} />
				</>
			) : (
				// Others need to know who a player is, so every page asks for a name first.
				<Route path="*" element={profilePage} />
			)}
		</Routes>
	)
}
