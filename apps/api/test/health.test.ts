import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import mysql from "mysql2/promise"
import request from "supertest"
import type { App } from "supertest/types.js"
import { afterEach, beforeAll, test, vi } from "vitest"

import { AppModule } from "../src/app.module.js"
import { migrateDatabase } from "../src/database/migrate.js"

const SERVER = "mysql://root:groups@127.0.0.1:23306"
const TEST_DATABASE = `${SERVER}/groups_test`

let app: INestApplication<App>

async function startApp(databaseUrl: string) {
	vi.stubEnv("DATABASE_URL", databaseUrl)
	const module = await Test.createTestingModule({ imports: [AppModule] }).compile()
	app = module.createNestApplication({ logger: false })
	await app.init()
}

beforeAll(async () => {
	const connection = await mysql.createConnection(SERVER)
	await connection.query("DROP DATABASE IF EXISTS groups_test")
	await connection.query("CREATE DATABASE groups_test")
	await connection.end()
})

afterEach(async () => {
	await app?.close()
})

test("migrates an empty database, and again without error, then reports healthy", async () => {
	await migrateDatabase(TEST_DATABASE)
	await migrateDatabase(TEST_DATABASE)
	await startApp(TEST_DATABASE)

	await request(app.getHttpServer()).get("/health").expect(200, { status: "ok" })
})

test("reports unavailable when the database cannot be reached", async () => {
	await startApp("mysql://root:groups@127.0.0.1:1/groups_test")

	await request(app.getHttpServer()).get("/health").expect(503)
})
