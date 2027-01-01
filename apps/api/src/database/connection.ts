import type { ConnectionOptions } from "mysql2/promise"

/**
 * With DATABASE_CA, the connection uses TLS and accepts only a server certificate signed by that
 * authority. DATABASE_CA holds the certificate itself, not the path of a file.
 */
export function connectionOptions(url: string | undefined): ConnectionOptions {
	const ca = process.env.DATABASE_CA
	return { uri: url, ...(ca && { ssl: { ca } }) }
}
