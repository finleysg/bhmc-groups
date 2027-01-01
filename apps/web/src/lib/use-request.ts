import { useState } from "react"

import { OFFLINE_MESSAGE } from "@/lib/api"

/** Runs requests for a form or button, and keeps track of whether one is running or failed. */
export function useRequest() {
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string>()

	/** The request returns an error message, or undefined when it works. Returns whether it worked. */
	async function run(request: () => Promise<string | undefined>): Promise<boolean> {
		setBusy(true)
		setError(undefined)
		const failure = await request().catch(() => OFFLINE_MESSAGE)
		setBusy(false)
		setError(failure)
		return !failure
	}

	return { busy, error, run }
}
