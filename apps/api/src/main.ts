import path from "node:path"

import { NestFactory } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import type { NextFunction, Request, Response } from "express"

import { AppModule } from "./app.module.js"

const app = await NestFactory.create<NestExpressApplication>(AppModule)
app.setGlobalPrefix("api")
// How many proxies are in front of this server. The sign-in limits need the caller's address, and a
// caller could make one up if this were higher than the real number.
app.set("trust proxy", Number(process.env.PROXY_HOPS ?? 0))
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
