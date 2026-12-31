import type { INestApplication } from "@nestjs/common"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, test } from "vitest"

import { migrateDatabase } from "../src/database/migrate.js"
import { createDatabase, startApp } from "./support.js"

let app: INestApplication<App>

afterEach(async () => {
	await app?.close()
})

test("migrates an empty database, and again without error, then reports healthy", async () => {
	const url = await createDatabase("groups_test")
	await migrateDatabase(url)
	await migrateDatabase(url)
	app = await startApp(url)

	await request(app.getHttpServer()).get("/health").expect(200, { status: "ok" })
})

test("reports unavailable when the database cannot be reached", async () => {
	app = await startApp("mysql://root:groups@127.0.0.1:1/groups_test")

	await request(app.getHttpServer()).get("/health").expect(503)
})
