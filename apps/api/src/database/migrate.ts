import path from "node:path"

import { drizzle } from "drizzle-orm/mysql2"
import { migrate } from "drizzle-orm/mysql2/migrator"
import mysql from "mysql2/promise"

import { connectionOptions } from "./connection.js"

/** Applies the migrations in `apps/api/drizzle` that the database doesn't have yet. */
export async function migrateDatabase(url: string): Promise<void> {
	const connection = await mysql.createConnection(connectionOptions(url))
	try {
		await migrate(drizzle(connection), {
			migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle"),
		})
	} finally {
		await connection.end()
	}
}

if (import.meta.main) {
	const url = process.env.DATABASE_URL
	if (!url) throw new Error("Set DATABASE_URL to the database to migrate")
	await migrateDatabase(url)
	console.log(`Database migrations are up to date on ${new URL(url).host}`)
}
