import { Injectable, type OnModuleDestroy } from "@nestjs/common"
import { drizzle } from "drizzle-orm/mysql2"
import mysql from "mysql2/promise"

@Injectable()
export class DatabaseService implements OnModuleDestroy {
	// Small, because the MySQL instance is shared with other sites.
	private readonly pool = mysql.createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5 })
	readonly db = drizzle(this.pool)

	async onModuleDestroy() {
		await this.pool.end()
	}
}
