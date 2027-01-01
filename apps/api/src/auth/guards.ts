import {
	type CanActivate,
	createParamDecorator,
	type ExecutionContext,
	ForbiddenException,
	Injectable,
	SetMetadata,
	UnauthorizedException,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import type { Request, Response } from "express"

import { type Session, SessionsService } from "./sessions.service.js"

type SessionRequest = Request & { session: Session }

const PUBLIC = "public"

/** Lets an endpoint be used without signing in. All others need a session. */
export const Public = () => SetMetadata(PUBLIC, true)

export const CurrentSession = createParamDecorator(
	(_data: unknown, context: ExecutionContext) =>
		context.switchToHttp().getRequest<SessionRequest>().session,
)

/**
 * Refuses changes sent by another website. SameSite cookies don't cover this, because browsers
 * treat every bhmc.org site as the same site.
 */
@Injectable()
export class OriginGuard implements CanActivate {
	canActivate(context: ExecutionContext): boolean {
		const { method, headers } = context.switchToHttp().getRequest<Request>()
		if (method === "GET" || method === "HEAD") return true
		// Only the host, because HTTPS ends at the proxy in front of this server.
		const { origin } = headers
		if (!origin || !URL.canParse(origin) || new URL(origin).host !== headers.host) {
			throw new ForbiddenException()
		}
		return true
	}
}

@Injectable()
export class SessionGuard implements CanActivate {
	constructor(
		private readonly reflector: Reflector,
		private readonly sessions: SessionsService,
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		if (this.reflector.getAllAndOverride(PUBLIC, [context.getHandler(), context.getClass()])) {
			return true
		}
		const http = context.switchToHttp()
		const request = http.getRequest<SessionRequest>()
		const session = await this.sessions.find(request, http.getResponse<Response>())
		if (!session) throw new UnauthorizedException()
		request.session = session
		return true
	}
}
