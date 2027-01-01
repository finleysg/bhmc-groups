import { Injectable, type OnModuleDestroy } from "@nestjs/common"
import { drizzle } from "drizzle-orm/mysql2"
import mysql from "mysql2/promise"

import { connectionOptions } from "./connection.js"

/** What the callback of db.transaction() receives. */
export type Transaction = Parameters<Parameters<DatabaseService["db"]["transaction"]>[0]>[0]

@Injectable()
export class DatabaseService implements OnModuleDestroy {
	// Small, because the MySQL instance is shared with other sites.
	private readonly pool = mysql.createPool({
		...connectionOptions(process.env.DATABASE_URL),
		connectionLimit: 5,
	})
	readonly db = drizzle(this.pool)

	async onModuleDestroy() {
		await this.pool.end()
	}
}
