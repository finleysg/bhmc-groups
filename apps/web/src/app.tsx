import { Header } from "@/components/header"
import { ServerStatus } from "@/components/server-status"
import { Sidebar } from "@/components/sidebar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function App() {
	return (
		<div className="flex min-h-screen flex-col">
			<Header />
			<div className="flex flex-1">
				<Sidebar />
				<main className="min-w-0 flex-1 p-4 lg:p-6">
					<h1 className="mb-4 text-2xl font-bold text-primary">BHMC Groups</h1>
					<Card className="max-w-md">
						<CardHeader>
							<CardTitle>Server</CardTitle>
						</CardHeader>
						<CardContent>
							<ServerStatus />
						</CardContent>
					</Card>
				</main>
			</div>
		</div>
	)
}
