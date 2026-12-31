import { useEffect, useState } from "react"

import { api } from "@/lib/api"

export function ServerStatus() {
	const [status, setStatus] = useState("Connecting…")

	useEffect(() => {
		api.GET("/api/health").then(
			({ data }) => setStatus(data ? "Connected" : "Not available"),
			() => setStatus("Not available"),
		)
	}, [])

	return <p role="status">{status}</p>
}
