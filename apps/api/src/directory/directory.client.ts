import {
	HttpException,
	HttpStatus,
	Injectable,
	Logger,
	ServiceUnavailableException,
} from "@nestjs/common"

/**
 * The only place that talks to the course directory, https://api.golfcourseapi.com/docs/api/. Use it
 * through DirectoryService, which keeps within the daily limit.
 */
@Injectable()
export class DirectoryClient {
	private readonly logger = new Logger(DirectoryClient.name)
	private readonly key = process.env.GOLF_COURSE_API_KEY

	/** Without a key, only saved courses can be found. */
	readonly enabled = !!this.key

	search<T>(query: string, read: (body: unknown) => T | undefined): Promise<T> {
		return this.request(`search?${new URLSearchParams({ search_query: query })}`, read)
	}

	get<T>(id: string, read: (body: unknown) => T | undefined): Promise<T> {
		return this.request(`courses/${id}`, read)
	}

	/** Never tries again by itself, because every request counts. */
	private async request<T>(path: string, read: (body: unknown) => T | undefined): Promise<T> {
		let problem: string
		try {
			const response = await fetch(`https://api.golfcourseapi.com/v1/${path}`, {
				headers: { Authorization: `Bearer ${this.key}` },
				signal: AbortSignal.timeout(10_000),
			})
			if (response.status === 429) throw limitReached()
			const result = response.ok ? read(await response.json()) : undefined
			if (result) return result
			problem = response.ok ? "an unexpected answer" : `status ${response.status}`
		} catch (error) {
			if (error instanceof HttpException) throw error
			problem = (error as Error).name
		}
		this.logger.error(`The course directory failed: ${problem}`)
		throw new ServiceUnavailableException(
			"We couldn't reach the course directory. Try again later, or enter the course yourself.",
		)
	}
}

export const limitReached = () =>
	new HttpException(
		{
			message:
				"The course directory has reached its limit for today. Try again tomorrow, or enter the course yourself.",
		},
		HttpStatus.TOO_MANY_REQUESTS,
	)
