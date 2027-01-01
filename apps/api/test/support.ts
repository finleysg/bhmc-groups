import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import mysql from "mysql2/promise"
import type { App } from "supertest/types.js"
import { vi } from "vitest"

import { AppModule } from "../src/app.module.js"
import { type Email, MailService } from "../src/mail/mail.service.js"

const SERVER = "mysql://root:groups@127.0.0.1:23306"

/** Creates an empty database. Test files run at the same time, so each needs its own name. */
export async function createDatabase(name: string): Promise<string> {
	const connection = await mysql.createConnection(SERVER)
	await connection.query(`DROP DATABASE IF EXISTS ${name}`)
	await connection.query(`CREATE DATABASE ${name}`)
	await connection.end()
	return `${SERVER}/${name}`
}

/** Starts the API with `sendMail` in place of the mail server. */
export async function startApp(
	databaseUrl: string,
	sendMail: (email: Email) => Promise<void> = () => Promise.resolve(),
): Promise<INestApplication<App>> {
	vi.stubEnv("DATABASE_URL", databaseUrl)
	const module = await Test.createTestingModule({ imports: [AppModule] })
		.overrideProvider(MailService)
		.useValue({ send: sendMail })
		.compile()
	const app = module.createNestApplication<INestApplication<App>>({ logger: false })
	await app.init()
	return app
}
