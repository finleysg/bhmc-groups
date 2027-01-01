import { execFileSync } from "node:child_process"
import { rootCertificates } from "node:tls"

import mysql from "mysql2/promise"
import { expect, test, vi } from "vitest"

import { connectionOptions } from "../src/database/connection.js"

const connect = () =>
	mysql.createConnection(connectionOptions("mysql://root:groups@127.0.0.1:23306/groups"))

test("with DATABASE_CA, connects over TLS and only to a server that authority signed", async () => {
	// MySQL signs its own certificate the first time it starts.
	const ca = ["exec", "--no-TTY", "mysql", "cat", "/var/lib/mysql/ca.pem"]
	vi.stubEnv("DATABASE_CA", execFileSync("docker", ["compose", ...ca], { encoding: "utf8" }))
	const connection = await connect()
	const [rows] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
	await connection.end()
	expect(rows).toEqual([
		{ Variable_name: "Ssl_cipher", Value: expect.stringMatching(/./) as string },
	])

	vi.stubEnv("DATABASE_CA", rootCertificates[0])
	await expect(connect()).rejects.toThrow(/certificate/)
})
