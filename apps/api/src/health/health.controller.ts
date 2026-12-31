import { Controller, Get, Logger, ServiceUnavailableException } from "@nestjs/common"
import { ApiOkResponse, ApiProperty, ApiServiceUnavailableResponse } from "@nestjs/swagger"
import { sql } from "drizzle-orm"

import { Public } from "../auth/guards.js"
import { DatabaseService } from "../database/database.service.js"

class HealthDto {
	@ApiProperty({ enum: ["ok"] })
	status!: "ok"
}

@Public()
@Controller("health")
export class HealthController {
	private readonly logger = new Logger(HealthController.name)

	constructor(private readonly database: DatabaseService) {}

	@Get()
	@ApiOkResponse({ type: HealthDto })
	@ApiServiceUnavailableResponse({ description: "The database cannot be reached" })
	async check(): Promise<HealthDto> {
		try {
			await this.database.db.execute(sql`SELECT 1`)
		} catch (error) {
			this.logger.error("The database cannot be reached", error)
			throw new ServiceUnavailableException()
		}
		return { status: "ok" }
	}
}
