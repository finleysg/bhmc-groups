import { useState } from "react"

import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OFFLINE_MESSAGE } from "@/lib/api"

interface Props {
	emailLabel: string
	submitLabel: string
	/** Remembers the request for this tab, because phones often reload a page left for the mail app. */
	storageKey: string
	/** Returns the challenge ID, or an error message. */
	sendCode: (email: string) => Promise<{ challengeId: string } | { failure: string }>
	/** Returns an error message, or undefined when it works. */
	submitCode: (challengeId: string, code: string) => Promise<string | undefined>
}

interface Sent {
	email: string
	challengeId: string
}

/** Asks for an email address, then for the code sent to it. */
export function EmailCodeForm({
	emailLabel,
	submitLabel,
	storageKey,
	sendCode,
	submitCode,
}: Props) {
	const [email, setEmail] = useState("")
	const [sent, setSent] = useState(() => readStored(storageKey))
	const [code, setCode] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string>()
	const [notice, setNotice] = useState<string>()

	function remember(next: Sent | null) {
		setSent(next)
		setCode("")
		try {
			if (next) sessionStorage.setItem(storageKey, JSON.stringify(next))
			else sessionStorage.removeItem(storageKey)
		} catch {
			// Only a reload loses the request.
		}
	}

	/** Runs a request that returns an error message or undefined, and returns whether it worked. */
	async function run(request: () => Promise<string | undefined>): Promise<boolean> {
		setBusy(true)
		setError(undefined)
		setNotice(undefined)
		const failure = await request().catch(() => OFFLINE_MESSAGE)
		setBusy(false)
		setError(failure)
		return !failure
	}

	function send(address: string): Promise<boolean> {
		return run(async () => {
			const result = await sendCode(address)
			if ("failure" in result) return result.failure
			remember({ email: address, challengeId: result.challengeId })
		})
	}

	async function resend(address: string) {
		if (await send(address)) setNotice("We sent a new code. Use that one from now on.")
	}

	async function submit({ challengeId }: Sent) {
		if (await run(() => submitCode(challengeId, code.replace(/\D/g, "")))) remember(null)
	}

	if (!sent) {
		return (
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault()
					void send(email.trim())
				}}
			>
				<Label htmlFor="email">{emailLabel}</Label>
				<Input
					id="email"
					type="email"
					autoComplete="email"
					required
					value={email}
					onChange={(event) => setEmail(event.target.value)}
				/>
				<FormError message={error} />
				<Button type="submit" size="lg" disabled={busy}>
					{busy ? "Sending…" : "Email me a code"}
				</Button>
			</form>
		)
	}

	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault()
				void submit(sent)
			}}
		>
			<p className="text-sm">
				We sent a six-digit code to <strong className="break-all">{sent.email}</strong>. It works
				for 10 minutes.
			</p>
			<Label htmlFor="code">Code</Label>
			<Input
				id="code"
				autoComplete="one-time-code"
				inputMode="numeric"
				autoFocus
				required
				value={code}
				onChange={(event) => setCode(event.target.value)}
			/>
			<FormError message={error} />
			<p role="status" className="text-sm empty:hidden">
				{notice}
			</p>
			<Button type="submit" size="lg" disabled={busy}>
				{submitLabel}
			</Button>
			<div className="flex flex-wrap justify-between gap-2">
				<Button
					type="button"
					variant="link"
					className="px-0"
					disabled={busy}
					onClick={() => void resend(sent.email)}
				>
					Send a new code
				</Button>
				<Button
					type="button"
					variant="link"
					className="px-0"
					disabled={busy}
					onClick={() => {
						setError(undefined)
						setNotice(undefined)
						remember(null)
					}}
				>
					Use a different email
				</Button>
			</div>
		</form>
	)
}

function readStored(key: string): Sent | null {
	try {
		return JSON.parse(sessionStorage.getItem(key) ?? "null") as Sent | null
	} catch {
		return null
	}
}
