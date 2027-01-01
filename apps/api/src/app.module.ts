import { BadRequestException, Module, ValidationPipe } from "@nestjs/common"
import { APP_GUARD, APP_PIPE } from "@nestjs/core"

import { AuthController } from "./auth/auth.controller.js"
import { CodesService } from "./auth/codes.service.js"
import { OriginGuard, SessionGuard } from "./auth/guards.js"
import { SessionsService } from "./auth/sessions.service.js"
import { DatabaseService } from "./database/database.service.js"
import { GroupsController, InvitationsController } from "./groups/groups.controller.js"
import { GroupsService } from "./groups/groups.service.js"
import { HealthController } from "./health/health.controller.js"
import { MailService } from "./mail/mail.service.js"
import { OutboxService } from "./mail/outbox.service.js"
import { ProfileController } from "./profile/profile.controller.js"

const validationPipe = new ValidationPipe({
	transform: true,
	whitelist: true,
	// One message, as in every other error, so the website can show it as it is.
	exceptionFactory: ([error]) => new BadRequestException(Object.values(error.constraints ?? {})[0]),
})

@Module({
	controllers: [
		HealthController,
		AuthController,
		ProfileController,
		GroupsController,
		InvitationsController,
	],
	providers: [
		DatabaseService,
		MailService,
		OutboxService,
		CodesService,
		SessionsService,
		GroupsService,
		{ provide: APP_GUARD, useClass: OriginGuard },
		{ provide: APP_GUARD, useClass: SessionGuard },
		{ provide: APP_PIPE, useValue: validationPipe },
	],
})
export class AppModule {}
