import { sql } from "drizzle-orm"
import {
	boolean,
	char,
	date,
	datetime,
	decimal,
	index,
	int,
	json,
	mysqlEnum,
	mysqlTable,
	primaryKey,
	text,
	unique,
	varchar,
} from "drizzle-orm/mysql-core"

import type { CourseSnapshot } from "../games/games.dto.js"
import type { DirectoryTeeDto } from "../directory/directory.dto.js"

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

export const groups = mysqlTable("groups", {
	id: char({ length: 36 }).primaryKey(),
	name: varchar({ length: 60 }).notNull(),
	// Null once the group is archived, so only open groups need different names. MySQL ignores case
	// and accents when it compares them, so "The Crew" and "the crew" can't both be open.
	openName: varchar("open_name", { length: 60 })
		.generatedAlwaysAs(sql`(if(\`archived_at\` is null, \`name\`, null))`, { mode: "virtual" })
		.unique(),
	// Whoever created the group, or the member they chose to take over.
	creatorId: char("creator_id", { length: 36 })
		.notNull()
		.references(() => users.id),
	createdAt: datetime("created_at", { fsp: 3 }).notNull(),
	// Set when the last member leaves.
	archivedAt: datetime("archived_at", { fsp: 3 }),
})

/** One row per player and group. Joining again reopens it. */
export const memberships = mysqlTable(
	"memberships",
	{
		groupId: char("group_id", { length: 36 })
			.notNull()
			.references(() => groups.id),
		userId: char("user_id", { length: 36 })
			.notNull()
			.references(() => users.id),
		joinedAt: datetime("joined_at", { fsp: 3 }).notNull(),
		// Null for a current member.
		endedAt: datetime("ended_at", { fsp: 3 }),
	},
	(table) => [
		primaryKey({ columns: [table.groupId, table.userId] }),
		index("memberships_user_id_ended_at").on(table.userId, table.endedAt),
	],
)

/** One row per invitation email, so sending it again adds a row and cancels the one before. */
export const invitations = mysqlTable(
	"invitations",
	{
		id: char({ length: 36 }).primaryKey(),
		groupId: char("group_id", { length: 36 })
			.notNull()
			.references(() => groups.id),
		// As in users.email. Whoever signs in with this address can accept.
		email: varchar({ length: 254 }).notNull(),
		invitedBy: char("invited_by", { length: 36 })
			.notNull()
			.references(() => users.id),
		status: mysqlEnum(["pending", "accepted", "declined", "cancelled"])
			.notNull()
			.default("pending"),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
		expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
	},
	(table) => [
		index("invitations_group_id_email").on(table.groupId, table.email),
		index("invitations_email_status").on(table.email, table.status),
		index("invitations_invited_by_created_at").on(table.invitedBy, table.createdAt),
	],
)

/**
 * Courses from the outside course directory, kept so that most searches don't need it. Separate from
 * the copies that groups make, so a change here never changes a group's course.
 */
export const directoryCourses = mysqlTable("directory_courses", {
	// The directory's own ID.
	id: char({ length: 8 }).primaryKey(),
	clubName: varchar("club_name", { length: 150 }).notNull(),
	courseName: varchar("course_name", { length: 150 }).notNull(),
	city: varchar({ length: 60 }).notNull(),
	state: varchar({ length: 60 }).notNull(),
	// Can have gaps, so it isn't in the tables that groups' courses use.
	tees: json().$type<DirectoryTeeDto[]>().notNull(),
	// When the directory last changed it. Only newer data from the directory replaces a row, so a
	// correction made here should set this to the time of the correction.
	updatedAt: datetime("updated_at", { fsp: 3 }).notNull(),
})

/** Requests made to the course directory each day, which its plan limits. */
export const directoryUsage = mysqlTable(
	"directory_usage",
	{
		// In UTC, as the directory counts them.
		day: date({ mode: "string" }).notNull(),
		// A player's ID, or "everyone" for the total.
		who: varchar({ length: 36 }).notNull(),
		requests: int().notNull(),
	},
	(table) => [primaryKey({ columns: [table.day, table.who] })],
)

/** Everyone can see every course. Members of the group that added it can change it. */
export const courses = mysqlTable(
	"courses",
	{
		id: char({ length: 36 }).primaryKey(),
		groupId: char("group_id", { length: 36 })
			.notNull()
			.references(() => groups.id),
		name: varchar({ length: 60 }).notNull(),
		// Groups can each have a course with the same name, so these help tell them apart.
		city: varchar({ length: 60 }).notNull(),
		// Two letters.
		state: char({ length: 2 }).notNull(),
		// An IANA name, such as America/Chicago.
		timeZone: varchar("time_zone", { length: 40 }).notNull(),
		// The course in the directory that this started from.
		directoryId: char("directory_id", { length: 8 }).references(() => directoryCourses.id),
		// Goes up with each change, so an edit that started from an older one can be refused.
		version: int().notNull().default(1),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
	},
	// Ignores case and accents.
	(table) => [unique("courses_group_id_name").on(table.groupId, table.name)],
)

// Saving a course replaces its tees, rating sets, and holes, so nothing else should refer to them.

export const tees = mysqlTable(
	"tees",
	{
		id: char({ length: 36 }).primaryKey(),
		courseId: char("course_id", { length: 36 })
			.notNull()
			.references(() => courses.id, { onDelete: "cascade" }),
		position: int().notNull(),
		name: varchar({ length: 30 }).notNull(),
	},
	(table) => [unique("tees_course_id_position").on(table.courseId, table.position)],
)

/** How a tee is rated for some players, such as men or women. */
export const ratingSets = mysqlTable(
	"rating_sets",
	{
		id: char({ length: 36 }).primaryKey(),
		teeId: char("tee_id", { length: 36 })
			.notNull()
			.references(() => tees.id, { onDelete: "cascade" }),
		position: int().notNull(),
		name: varchar({ length: 30 }).notNull(),
		courseRating: decimal("course_rating", { precision: 3, scale: 1, mode: "number" }).notNull(),
		slope: int().notNull(),
	},
	(table) => [unique("rating_sets_tee_id_position").on(table.teeId, table.position)],
)

export const holes = mysqlTable(
	"holes",
	{
		ratingSetId: char("rating_set_id", { length: 36 })
			.notNull()
			.references(() => ratingSets.id, { onDelete: "cascade" }),
		// 1 to 18.
		number: int().notNull(),
		par: int().notNull(),
		// The hole's handicap: 1 is the first to get a stroke.
		strokeIndex: int("stroke_index").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.ratingSetId, table.number] }),
		unique("holes_rating_set_id_stroke_index").on(table.ratingSetId, table.strokeIndex),
	],
)

export const games = mysqlTable(
	"games",
	{
		id: char({ length: 36 }).primaryKey(),
		groupId: char("group_id", { length: 36 })
			.notNull()
			.references(() => groups.id),
		// Made from the course and date.
		name: varchar({ length: 100 }).notNull(),
		// Always a current member of the group, who may not be playing.
		organizerId: char("organizer_id", { length: 36 })
			.notNull()
			.references(() => users.id),
		// As in courses. Counts changes to the setup, not to who is playing.
		version: int().notNull().default(1),
		// A cancelled game keeps its players, in case it is reinstated.
		cancelledAt: datetime("cancelled_at", { fsp: 3 }),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
	},
	(table) => [unique("games_group_id_name").on(table.groupId, table.name)],
)

/** One day of a game. Players sign up for each round, because some events last two days. */
export const rounds = mysqlTable(
	"rounds",
	{
		id: char({ length: 36 }).primaryKey(),
		gameId: char("game_id", { length: 36 })
			.notNull()
			.references(() => games.id),
		// 1 for the first day.
		number: int().notNull(),
		courseId: char("course_id", { length: 36 })
			.notNull()
			.references(() => courses.id),
		// The course as it was when it was chosen, so later changes to it don't change the game.
		course: json().$type<CourseSnapshot>().notNull(),
		// For hole handicaps that have to be the same for everyone.
		referenceTee: varchar("reference_tee", { length: 30 }).notNull(),
		referenceRating: varchar("reference_rating", { length: 30 }).notNull(),
		// The first tee time.
		startsAt: datetime("starts_at", { fsp: 3 }).notNull(),
		playerLimit: int("player_limit"),
		// Signup closes when the round starts if this is null.
		signupDeadline: datetime("signup_deadline", { fsp: 3 }),
		// 1 when players don't play in teams, or 2 or 4.
		teamSize: int("team_size").notNull().default(1),
		// As in courses. Counts changes to the pairings.
		pairingsVersion: int("pairings_version").notNull().default(1),
	},
	(table) => [unique("rounds_game_id_number").on(table.gameId, table.number)],
)

/** Players who start together. Its players are in round_entries. */
export const pairings = mysqlTable(
	"pairings",
	{
		id: char({ length: 36 }).primaryKey(),
		roundId: char("round_id", { length: 36 })
			.notNull()
			.references(() => rounds.id),
		startsAt: datetime("starts_at", { fsp: 3 }).notNull(),
	},
	(table) => [index("pairings_round_id_starts_at").on(table.roundId, table.startsAt)],
)

/** A player's answer for a round. Players who haven't answered have no row. */
export const roundEntries = mysqlTable(
	"round_entries",
	{
		id: char({ length: 36 }).primaryKey(),
		roundId: char("round_id", { length: 36 })
			.notNull()
			.references(() => rounds.id),
		userId: char("user_id", { length: 36 })
			.notNull()
			.references(() => users.id),
		status: mysqlEnum(["in", "waitlisted", "out"]).notNull(),
		// The order of signing up, which is the order of the waitlist.
		sequence: int().notNull(),
		// For this round only. Changing the profile later doesn't change it.
		handicapIndex: decimal("handicap_index", { precision: 3, scale: 1, mode: "number" }),
		// Names in the round's copy of the course. Null when that course doesn't have the player's tee.
		tee: varchar({ length: 30 }),
		rating: varchar({ length: 30 }),
		notes: varchar({ length: 200 }).notNull(),
		// Only for players who are in.
		pairingId: char("pairing_id", { length: 36 }).references(() => pairings.id),
		// 0 to 3, the player's place in the pairing's order. A pairing is one team of four, or slots 0
		// and 1 are one team of two and slots 2 and 3 are another. Gaps are missing players.
		slot: int(),
	},
	(table) => [
		unique("round_entries_round_id_user_id").on(table.roundId, table.userId),
		unique("round_entries_pairing_id_slot").on(table.pairingId, table.slot),
		index("round_entries_user_id").on(table.userId),
	],
)

/**
 * One set of scores for a round. Scores belong to this and not to the entry, so that formats where a
 * team shares one score can have a card for the team.
 */
export const scorecards = mysqlTable("scorecards", {
	id: char({ length: 36 }).primaryKey(),
	entryId: char("entry_id", { length: 36 })
		.notNull()
		.unique()
		.references(() => roundEntries.id, { onDelete: "cascade" }),
})

const HOLE_STATUSES = ["strokes", "pickup", "unplayed"] as const

/** The current scores. A card has all 18 from the start, so "unplayed" is never a missing row. */
export const holeScores = mysqlTable(
	"hole_scores",
	{
		cardId: char("card_id", { length: 36 })
			.notNull()
			.references(() => scorecards.id, { onDelete: "cascade" }),
		// 1 to 18.
		hole: int().notNull(),
		status: mysqlEnum(HOLE_STATUSES).notNull(),
		// Gross. Null unless the status is "strokes".
		strokes: int(),
		// Counts changes to this hole.
		version: int().notNull(),
	},
	(table) => [primaryKey({ columns: [table.cardId, table.hole] })],
)

/** Every change to a score. Rows are only ever added. */
export const scoreChanges = mysqlTable(
	"score_changes",
	{
		// Made by the device, so a change that is sent twice is made once.
		id: char({ length: 36 }).primaryKey(),
		cardId: char("card_id", { length: 36 })
			.notNull()
			.references(() => scorecards.id, { onDelete: "cascade" }),
		hole: int().notNull(),
		status: mysqlEnum(HOLE_STATUSES).notNull(),
		strokes: int(),
		// The version of the hole that this made, from the one before it.
		version: int().notNull(),
		changedBy: char("changed_by", { length: 36 })
			.notNull()
			.references(() => users.id),
		// At the time, because the organizer can change.
		byOrganizer: boolean("by_organizer").notNull(),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
	},
	(table) => [
		unique("score_changes_card_id_hole_version").on(table.cardId, table.hole, table.version),
	],
)

/** Email waiting to be sent. Written in the same transaction as the change it is about. */
export const emailOutbox = mysqlTable(
	"email_outbox",
	{
		id: char({ length: 36 }).primaryKey(),
		to: varchar({ length: 254 }).notNull(),
		subject: varchar({ length: 255 }).notNull(),
		text: text().notNull(),
		attempts: int().notNull().default(0),
		createdAt: datetime("created_at", { fsp: 3 }).notNull(),
		// Null once it is sent or given up on.
		nextAttemptAt: datetime("next_attempt_at", { fsp: 3 }),
		sentAt: datetime("sent_at", { fsp: 3 }),
	},
	(table) => [
		index("email_outbox_next_attempt_at").on(table.nextAttemptAt),
		index("email_outbox_created_at").on(table.createdAt),
	],
)
