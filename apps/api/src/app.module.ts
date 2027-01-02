import { BadRequestException, Module, ValidationPipe } from "@nestjs/common"
import { APP_GUARD, APP_PIPE } from "@nestjs/core"

import { AuthController } from "./auth/auth.controller.js"
import { CodesService } from "./auth/codes.service.js"
import { OriginGuard, SessionGuard } from "./auth/guards.js"
import { SessionsService } from "./auth/sessions.service.js"
import { CoursesController } from "./courses/courses.controller.js"
import { CoursesService } from "./courses/courses.service.js"
import { DatabaseService } from "./database/database.service.js"
import { DirectoryClient } from "./directory/directory.client.js"
import { DirectoryController } from "./directory/directory.controller.js"
import { DirectoryService } from "./directory/directory.service.js"
import { GamesController, MyGamesController } from "./games/games.controller.js"
import { GamesService } from "./games/games.service.js"
import { PairingsService } from "./games/pairings.service.js"
import { ScoresController } from "./games/scores.controller.js"
import { ScoresService } from "./games/scores.service.js"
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
	exceptionFactory: ([error]) => {
		// A problem inside a nested object is on its innermost child.
		while (!error.constraints && error.children?.length) error = error.children[0]
		return new BadRequestException(Object.values(error.constraints ?? {})[0])
	},
})

@Module({
	controllers: [
		HealthController,
		AuthController,
		ProfileController,
		GroupsController,
		InvitationsController,
		CoursesController,
		DirectoryController,
		GamesController,
		MyGamesController,
		ScoresController,
	],
	providers: [
		DatabaseService,
		MailService,
		OutboxService,
		CodesService,
		SessionsService,
		GroupsService,
		CoursesService,
		DirectoryClient,
		DirectoryService,
		GamesService,
		PairingsService,
		ScoresService,
		{ provide: APP_GUARD, useClass: OriginGuard },
		{ provide: APP_GUARD, useClass: SessionGuard },
		{ provide: APP_PIPE, useValue: validationPipe },
	],
})
export class AppModule {}
