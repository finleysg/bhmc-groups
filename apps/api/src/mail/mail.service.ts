import { Injectable } from "@nestjs/common"
import { createTransport } from "nodemailer"

import { requireEnv } from "../env.js"

export interface Email {
	to: string
	subject: string
	text: string
}

/** The only place that knows how email is sent. Any provider with SMTP works by changing SMTP_URL. */
@Injectable()
export class MailService {
	private readonly from = requireEnv("MAIL_FROM")
	private readonly transport = createTransport({
		url: requireEnv("SMTP_URL"),
		// Someone is waiting for the code, so fail long before the defaults of up to ten minutes.
		connectionTimeout: 10_000,
		greetingTimeout: 10_000,
		socketTimeout: 10_000,
	})

	async send(email: Email): Promise<void> {
		await this.transport.sendMail({ from: this.from, ...email })
	}
}
