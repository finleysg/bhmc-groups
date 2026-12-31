import { ServerStatus } from "@/components/server-status"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function HomePage() {
	return (
		<>
			<h1 className="mb-4 text-2xl font-bold text-primary">BHMC Groups</h1>
			<Card className="max-w-md">
				<CardHeader>
					<CardTitle>Server</CardTitle>
				</CardHeader>
				<CardContent>
					<ServerStatus />
				</CardContent>
			</Card>
		</>
	)
}
