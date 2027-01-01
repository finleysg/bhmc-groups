import type { ConnectionOptions } from "mysql2/promise"

/**
 * How to connect to a database. With DATABASE_CA, the connection is encrypted and the server has to
 * have a certificate from that authority. Production needs it, because MySQL doesn't accept a
 * password over an unencrypted connection that it hasn't seen before.
 */
export function connectionTo(uri: string | undefined): ConnectionOptions {
	// A setting typed on one line has \n in place of each line break.
	const ca = process.env.DATABASE_CA?.replaceAll("\\n", "\n")
	return ca ? { uri, ssl: { ca } } : { uri }
}
