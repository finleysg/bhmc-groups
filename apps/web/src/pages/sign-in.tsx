import { EmailCodeForm } from "@/components/email-code-form"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { api, errorMessage, type Profile } from "@/lib/api"

export function SignInPage({ onSignIn }: { onSignIn: (profile: Profile) => void }) {
	return (
		<Card className="mx-auto max-w-md">
			<CardHeader>
				<CardTitle>
					<h1>Sign in</h1>
				</CardTitle>
				<CardDescription>
					No password needed. If you're new, this creates your account.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<EmailCodeForm
					emailLabel="Email"
					submitLabel="Sign in"
					storageKey="sign-in-email"
					sendCode={async (email) => {
						const { error, response } = await api.POST("/api/auth/code", { body: { email } })
						return response.ok ? undefined : errorMessage(error)
					}}
					submitCode={async (email, code) => {
						const { data, error } = await api.POST("/api/auth/session", { body: { email, code } })
						if (!data) return errorMessage(error)
						onSignIn(data)
					}}
				/>
			</CardContent>
		</Card>
	)
}
