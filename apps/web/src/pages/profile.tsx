import { type ReactNode, type SubmitEvent, useState } from "react"

import { EmailCodeForm } from "@/components/email-code-form"
import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, errorMessage, OFFLINE_MESSAGE, type Profile } from "@/lib/api"
import { formatIndex, formatPhone, parseIndex, parsePhone } from "@/lib/profile-format"

interface Props {
	profile: Profile
	onChange: (profile: Profile) => void
}

export function ProfilePage({ profile, onChange }: Props) {
	return (
		<div className="flex max-w-md flex-col gap-4">
			<h1 className="text-2xl font-bold text-primary">Profile</h1>
			{!profile.name && <p>Welcome! Add your name so other players know who you are.</p>}
			<DetailsCard profile={profile} onChange={onChange} />
			{profile.name && <EmailCard profile={profile} onChange={onChange} />}
		</div>
	)
}

function DetailsCard({ profile, onChange }: Props) {
	const [name, setName] = useState(profile.name ?? "")
	const [index, setIndex] = useState(formatIndex(profile.handicapIndex))
	const [phone, setPhone] = useState(formatPhone(profile.phone))
	const [shareEmail, setShareEmail] = useState(profile.shareEmail)
	const [sharePhone, setSharePhone] = useState(profile.sharePhone)
	const [showErrors, setShowErrors] = useState(false)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string>()
	const [saved, setSaved] = useState(false)

	const handicapIndex = parseIndex(index)
	const phoneDigits = parsePhone(phone)

	async function save(event: SubmitEvent) {
		event.preventDefault()
		setSaved(false)
		setError(undefined)
		setShowErrors(true)
		if (!name.trim() || handicapIndex === undefined || phoneDigits === undefined) return

		setBusy(true)
		try {
			const { data, error } = await api.PUT("/api/profile", {
				body: { name, handicapIndex, phone: phoneDigits, shareEmail, sharePhone },
			})
			if (data) {
				setIndex(formatIndex(data.handicapIndex))
				setPhone(formatPhone(data.phone))
				setSaved(true)
				onChange(data)
			} else {
				setError(errorMessage(error))
			}
		} catch {
			setError(OFFLINE_MESSAGE)
		} finally {
			setBusy(false)
		}
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Your details</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<form
					className="flex flex-col gap-5"
					noValidate
					onSubmit={(event) => void save(event)}
					onChange={() => setSaved(false)}
				>
					<Field
						id="name"
						label="Name"
						autoComplete="name"
						maxLength={100}
						value={name}
						onValueChange={setName}
						error={showErrors && !name.trim() ? "Enter your name." : undefined}
					/>
					<Field
						id="handicap-index"
						label="Handicap index"
						hint="Optional. For a plus handicap, type the plus sign, such as +2.4. Members of your groups can see your name and index."
						value={index}
						onValueChange={setIndex}
						error={
							showErrors && handicapIndex === undefined
								? "Enter an index between +10 and 54, such as 12.3."
								: undefined
						}
					/>
					<Field
						id="phone"
						label="Phone"
						hint="Optional."
						type="tel"
						autoComplete="tel"
						value={phone}
						onValueChange={setPhone}
						error={
							showErrors && phoneDigits === undefined
								? "Enter a ten-digit phone number."
								: undefined
						}
					/>
					<fieldset className="flex flex-col gap-3">
						<legend className="mb-3 text-sm font-medium">Let members of your groups see</legend>
						<Label className="py-1">
							<Checkbox
								checked={shareEmail}
								onCheckedChange={(checked) => setShareEmail(checked === true)}
							/>
							My email address
						</Label>
						<Label className="py-1">
							<Checkbox
								checked={sharePhone}
								onCheckedChange={(checked) => setSharePhone(checked === true)}
							/>
							My phone number
						</Label>
					</fieldset>
					<FormError message={error} />
					<div className="flex items-center gap-4">
						<Button type="submit" size="lg" disabled={busy}>
							{busy ? "Saving…" : "Save"}
						</Button>
						<p role="status" className="text-sm">
							{saved && "Saved"}
						</p>
					</div>
				</form>
			</CardContent>
		</Card>
	)
}

function EmailCard({ profile, onChange }: Props) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Email</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<p className="text-sm">
					You sign in with <strong className="break-all">{profile.email}</strong>.
				</p>
				<EmailCodeForm
					emailLabel="New email"
					submitLabel="Change email"
					// Per player, so the next one to sign in on this tab doesn't see it.
					storageKey={`new-email-${profile.id}`}
					sendCode={async (email) => {
						const { data, error } = await api.POST("/api/profile/email/code", {
							body: { email },
						})
						return data ?? { failure: errorMessage(error) }
					}}
					submitCode={async (challengeId, code) => {
						const { data, error } = await api.PUT("/api/profile/email", {
							body: { challengeId, code },
						})
						if (!data) return errorMessage(error)
						onChange(data)
					}}
				/>
			</CardContent>
		</Card>
	)
}

function Field({
	id,
	label,
	hint,
	error,
	onValueChange,
	...input
}: Omit<React.ComponentProps<"input">, "id" | "onChange"> & {
	id: string
	label: string
	hint?: ReactNode
	error?: string
	onValueChange: (value: string) => void
}) {
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				aria-invalid={!!error}
				aria-describedby={`${id}-hint ${id}-error`}
				onChange={(event) => onValueChange(event.target.value)}
				{...input}
			/>
			{hint && (
				<p id={`${id}-hint`} className="text-sm text-muted-foreground">
					{hint}
				</p>
			)}
			<FormError id={`${id}-error`} message={error} />
		</div>
	)
}
