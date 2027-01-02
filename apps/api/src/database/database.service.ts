import { Injectable, type OnApplicationShutdown } from "@nestjs/common"
import { DrizzleQueryError } from "drizzle-orm"
import { drizzle } from "drizzle-orm/mysql2"
import mysql from "mysql2/promise"

import { connectionTo } from "./connection.js"

/** What the callback of db.transaction() receives. */
export type Transaction = Parameters<Parameters<DatabaseService["db"]["transaction"]>[0]>[0]

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
	// Small, because the MySQL instance is shared with other sites.
	private readonly pool = mysql.createPool({
		...connectionTo(process.env.DATABASE_URL),
		connectionLimit: 5,
	})
	readonly db = drizzle(this.pool)

	// The last step of a shutdown, so requests and email in progress can finish first.
	async onApplicationShutdown() {
		await this.pool.end()
	}
}

/** Whether a query failed because a unique value is already in use. */
export function isDuplicate(error: unknown): boolean {
	const cause = error instanceof DrizzleQueryError ? error.cause : undefined
	return cause !== undefined && "code" in cause && cause.code === "ER_DUP_ENTRY"
}
