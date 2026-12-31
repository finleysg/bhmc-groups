import path from "node:path"

import { NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import type { NextFunction, Request, Response } from "express"

import { AppModule } from "./app.module.js"

const app = await NestFactory.create<NestExpressApplication>(AppModule)
app.setGlobalPrefix("api")
// The proxy in front of this server says who is calling, which the sign-in limits need.
app.set("trust proxy", 1)
const website = path.resolve(import.meta.dirname, "../../web/dist")
app.useStaticAssets(website)
// The website has its own routes, so any other address without a file extension loads it.
app.use((request: Request, response: Response, next: NextFunction) => {
	if (request.method === "GET" && /^\/(?!api(\/|$))[^.]*$/.test(request.path)) {
		response.sendFile("index.html", { root: website })
	} else {
		next()
	}
})
app.enableShutdownHooks()
await app.listen(process.env.PORT ?? 3000)
