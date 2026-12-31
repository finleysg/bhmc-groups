import { writeFile } from "node:fs/promises"

import { NestFactory } from "@nestjs/core"
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger"

import { AppModule } from "./app.module.js"

// Preview mode reads the controllers without connecting to the database.
const app = await NestFactory.create(AppModule, { preview: true, logger: ["error"] })
app.setGlobalPrefix("api")
const document = SwaggerModule.createDocument(
	app,
	new DocumentBuilder().setTitle("BHMC Groups").build(),
)
await writeFile("openapi.json", JSON.stringify(document, null, "\t") + "\n")
