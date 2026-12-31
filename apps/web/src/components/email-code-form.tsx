import { useState } from "react"

import { FormError } from "@/components/form-message"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OFFLINE_MESSAGE } from "@/lib/api"

interface Props {
	emailLabel: string
	submitLabel: string
	/** Remembers the address for this tab, because phones often reload a page left for the mail app. */
	storageKey: string
	/** Both return an error message, or undefined when they work. */
	sendCode: (email: string) => Promise<string | undefined>
	submitCode: (email: string, code: string) => Promise<string | undefined>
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
	const [sentTo, setSentTo] = useState(() => readStored(storageKey))
	const [code, setCode] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string>()
	const [notice, setNotice] = useState<string>()

	function rememberSentTo(address: string | null) {
		setSentTo(address)
		setCode("")
		try {
			if (address) sessionStorage.setItem(storageKey, address)
			else sessionStorage.removeItem(storageKey)
		} catch {
			// Only a reload loses the address.
		}
	}

	async function run(request: () => Promise<string | undefined>, done: () => void) {
		setBusy(true)
		setError(undefined)
		setNotice(undefined)
		const failure = await request().catch(() => OFFLINE_MESSAGE)
		setBusy(false)
		if (failure) setError(failure)
		else done()
	}

	if (!sentTo) {
		return (
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault()
					const address = email.trim()
					void run(
						() => sendCode(address),
						() => rememberSentTo(address),
					)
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
				void run(
					() => submitCode(sentTo, code.replace(/\D/g, "")),
					() => rememberSentTo(null),
				)
			}}
		>
			<p className="text-sm">
				We sent a six-digit code to <strong className="break-all">{sentTo}</strong>. It works for 10
				minutes.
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
					onClick={() =>
						void run(
							() => sendCode(sentTo),
							() => setNotice("We sent a new code. The old one no longer works."),
						)
					}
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
						rememberSentTo(null)
					}}
				>
					Use a different email
				</Button>
			</div>
		</form>
	)
}

function readStored(key: string): string | null {
	try {
		return sessionStorage.getItem(key)
	} catch {
		return null
	}
}
