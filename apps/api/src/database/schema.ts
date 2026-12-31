import {
	boolean,
	char,
	datetime,
	decimal,
	index,
	int,
	mysqlTable,
	varchar,
} from "drizzle-orm/mysql-core"

// After a change, `pnpm --filter api db:generate` writes the migration.

export const users = mysqlTable("users", {
	id: char({ length: 36 }).primaryKey(),
	// Lowercase ASCII only (see EmailDto), because MySQL compares "é" and "e" as equal.
	email: varchar({ length: 254 }).notNull().unique(),
	// Null until the player fills in their profile.
	name: varchar({ length: 100 }),
	// Ten digits.
	phone: char({ length: 10 }),
	// A plus handicap is negative, as in packages/scoring.
	handicapIndex: decimal("handicap_index", { precision: 3, scale: 1, mode: "number" }),
	shareEmail: boolean("share_email").notNull().default(false),
	sharePhone: boolean("share_phone").notNull().default(false),
	createdAt: datetime("created_at", { fsp: 3 }).notNull(),
})

/** Emailed one-time codes. Only the newest one for an address works. */
export const authChallenges = mysqlTable(
	"auth_challenges",
	{
		id: char({ length: 36 }).primaryKey(),
		email: varchar({ length: 254 }).notNull(),
		// Set when a signed-in player is changing their address. Null for a sign-in.
		userId: char("user_id", { length: 36 }).references(() => users.id),
		codeDigest: char("code_digest", { length: 64 }).notNull(),
		attempts: int().notNull().default(0),
		ip: varchar({ length: 45 }).notNull(),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
		expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
		consumedAt: datetime("consumed_at", { fsp: 3 }),
	},
	(table) => [
		index("auth_challenges_email_created_at").on(table.email, table.createdAt),
		index("auth_challenges_ip_created_at").on(table.ip, table.createdAt),
		index("auth_challenges_created_at").on(table.createdAt),
	],
)

export const sessions = mysqlTable(
	"sessions",
	{
		// The token itself is only in the player's cookie.
		tokenDigest: char("token_digest", { length: 64 }).primaryKey(),
		userId: char("user_id", { length: 36 })
			.notNull()
			.references(() => users.id),
		expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
	},
	(table) => [index("sessions_expires_at").on(table.expiresAt)],
)
