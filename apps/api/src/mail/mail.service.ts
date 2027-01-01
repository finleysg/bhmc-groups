import { Injectable } from "@nestjs/common"

import { requireEnv } from "../env.js"

export interface Email {
	to: string
	subject: string
	text: string
}

/** The code says what went wrong, and is safe to log because it never contains an address. */
class MailError extends Error {
	constructor(readonly code: string) {
		super(`The email could not be sent: ${code}`)
	}
}

/**
 * The only place that knows how email is sent: through Mailgun, or to Mailpit when MAILPIT_URL is
 * set, for local development and tests.
 */
@Injectable()
export class MailService {
	private readonly from = requireEnv("MAIL_FROM")
	private readonly request = process.env.MAILPIT_URL
		? this.toMailpit(process.env.MAILPIT_URL)
		: this.toMailgun(requireEnv("MAILGUN_SENDER_DOMAIN"), requireEnv("MAILGUN_API_KEY"))

	async send(email: Email): Promise<void> {
		const [url, init] = this.request(email)
		let response: Response
		try {
			// Someone may be waiting for a sign-in code.
			response = await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(10_000) })
		} catch (error) {
			throw new MailError((error as Error).name)
		}
		if (!response.ok) throw new MailError(`HTTP ${response.status}`)
	}

	private toMailgun(domain: string, key: string) {
		const url = `https://api.mailgun.net/v3/${domain}/messages`
		const headers = { Authorization: `Basic ${Buffer.from(`api:${key}`).toString("base64")}` }
		return ({ to, subject, text }: Email): [string, RequestInit] => {
			const body = new FormData()
			for (const [name, value] of Object.entries({ from: this.from, to, subject, text })) {
				body.set(name, value)
			}
			return [url, { headers, body }]
		}
	}

	private toMailpit(url: string) {
		const headers = { "Content-Type": "application/json" }
		return ({ to, subject, text }: Email): [string, RequestInit] => {
			const email = {
				From: { Email: this.from },
				To: [{ Email: to }],
				Subject: subject,
				Text: text,
			}
			return [`${url}/api/v1/send`, { headers, body: JSON.stringify(email) }]
		}
	}
}
