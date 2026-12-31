import path from "node:path"

import { NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"

import { AppModule } from "./app.module.js"

const app = await NestFactory.create<NestExpressApplication>(AppModule)
app.setGlobalPrefix("api")
app.useStaticAssets(path.resolve(import.meta.dirname, "../../web/dist"))
app.enableShutdownHooks()
await app.listen(process.env.PORT ?? 3000)
