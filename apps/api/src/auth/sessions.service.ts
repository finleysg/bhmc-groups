import { createHash, randomBytes } from "node:crypto"

import { Injectable } from "@nestjs/common"
import { and, eq, gt, lt } from "drizzle-orm"
import type { Request, Response } from "express"

import { DatabaseService, type Transaction } from "../database/database.service.js"
import { sessions } from "../database/schema.js"

const DAY = 24 * 60 * 60_000
// Since the last visit, so nobody has to sign in again after a winter off.
const SESSION_LIFETIME = 365 * DAY

// The __Host- prefix stops other bhmc.org sites from setting or receiving this cookie. Browsers
// require Secure with it, which Chrome and Firefox also allow on http://localhost. Safari doesn't.
const COOKIE = "__Host-session"
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const

export interface Session {
	tokenDigest: string
	userId: string
}

@Injectable()
export class SessionsService {
	constructor(private readonly database: DatabaseService) {}

	/** Returns the token for setCookie. */
	async create(tx: Transaction, userId: string): Promise<string> {
		await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()))
		const token = randomBytes(32).toString("base64url")
		await tx.insert(sessions).values({
			tokenDigest: digest(token),
			userId,
			expiresAt: new Date(Date.now() + SESSION_LIFETIME),
		})
		return token
	}

	/** Finds the session for a request, and extends it at most once a day. */
	async find(request: Request, response: Response): Promise<Session | undefined> {
		const token = request.headers.cookie?.match(/(?:^|; )__Host-session=([^;]+)/)?.[1]
		if (!token) return undefined
		const [session] = await this.database.db
			.select()
			.from(sessions)
			.where(and(eq(sessions.tokenDigest, digest(token)), gt(sessions.expiresAt, new Date())))
		if (!session) return undefined

		const expiresAt = new Date(Date.now() + SESSION_LIFETIME)
		if (expiresAt.getTime() - session.expiresAt.getTime() > DAY) {
			await this.database.db
				.update(sessions)
				.set({ expiresAt })
				.where(eq(sessions.tokenDigest, session.tokenDigest))
			this.setCookie(response, token)
		}
		return session
	}

	async revoke(session: Session): Promise<void> {
		await this.database.db.delete(sessions).where(eq(sessions.tokenDigest, session.tokenDigest))
	}

	setCookie(response: Response, token: string): void {
		response.cookie(COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_LIFETIME })
	}

	clearCookie(response: Response): void {
		response.clearCookie(COOKIE, COOKIE_OPTIONS)
	}
}

function digest(token: string): string {
	return createHash("sha256").update(token).digest("hex")
}
