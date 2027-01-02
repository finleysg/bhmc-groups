import { execFileSync } from "node:child_process"
import { rootCertificates } from "node:tls"

import mysql from "mysql2/promise"
import { afterAll, beforeEach, expect, test, vi } from "vitest"

import { connectionTo } from "../src/database/connection.js"

const SERVER = "127.0.0.1:23306"
const UNCHECKED = '?ssl={"rejectUnauthorized":false}'

const root = mysql.createPool(`mysql://root:groups@${SERVER}`)
// MySQL signs its own certificate the first time it starts.
const ca = execFileSync(
	"docker",
	["compose", "exec", "--no-TTY", "mysql", "cat", "/var/lib/mysql/ca.pem"],
	{ encoding: "utf8" },
)

beforeEach(async () => {
	vi.unstubAllEnvs()
	// MySQL remembers a login after its first use, and then accepts it without encryption.
	await root.query("DROP USER IF EXISTS tls_test")
	await root.query("CREATE USER tls_test IDENTIFIED BY 'secret'")
})

afterAll(async () => {
	await root.query("DROP USER IF EXISTS tls_test")
	await root.end()
})

/** Connects with a new login, and returns the encryption in use. */
async function connect(ending = ""): Promise<string> {
	const url = `mysql://tls_test:secret@${SERVER}/${ending}`
	const connection = await mysql.createConnection(connectionTo(url))
	try {
		const [rows] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
		return (rows as { Value: string }[])[0].Value
	} finally {
		await connection.end()
	}
}

test.each([
	["as in the file", ca],
	["on one line", ca.replaceAll("\n", "\\n")],
])("a new login works over TLS with the certificate %s", async (_, value) => {
	vi.stubEnv("DATABASE_CA", value)
	expect(await connect()).not.toBe("")
})

test("a server that the authority didn't sign is refused, whatever the URL says", async () => {
	vi.stubEnv("DATABASE_CA", rootCertificates[0])
	await expect(connect()).rejects.toThrow(/certificate/)
	await expect(connect(UNCHECKED)).rejects.toThrow(/certificate/)
})

test("without a certificate, a new login is refused unless the URL asks for encryption", async () => {
	await expect(connect()).rejects.toThrow(/TLS/)
	expect(await connect(UNCHECKED)).not.toBe("")
})
