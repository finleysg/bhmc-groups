CREATE TABLE `games` (
	`id` char(36) NOT NULL,
	`group_id` char(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`organizer_id` char(36) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`cancelled_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `games_id` PRIMARY KEY(`id`),
	CONSTRAINT `games_group_id_name` UNIQUE(`group_id`,`name`)
);
--> statement-breakpoint
CREATE TABLE `round_entries` (
	`id` char(36) NOT NULL,
	`round_id` char(36) NOT NULL,
	`user_id` char(36) NOT NULL,
	`status` enum('in','waitlisted','out') NOT NULL,
	`sequence` int NOT NULL,
	`handicap_index` decimal(3,1),
	`tee` varchar(30),
	`rating` varchar(30),
	`notes` varchar(200) NOT NULL,
	CONSTRAINT `round_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `round_entries_round_id_user_id` UNIQUE(`round_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `rounds` (
	`id` char(36) NOT NULL,
	`game_id` char(36) NOT NULL,
	`number` int NOT NULL,
	`course_id` char(36) NOT NULL,
	`course` json NOT NULL,
	`reference_tee` varchar(30) NOT NULL,
	`reference_rating` varchar(30) NOT NULL,
	`starts_at` datetime(3) NOT NULL,
	`player_limit` int,
	`signup_deadline` datetime(3),
	CONSTRAINT `rounds_id` PRIMARY KEY(`id`),
	CONSTRAINT `rounds_game_id_number` UNIQUE(`game_id`,`number`)
);
--> statement-breakpoint
ALTER TABLE `games` ADD CONSTRAINT `games_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `games` ADD CONSTRAINT `games_organizer_id_users_id_fk` FOREIGN KEY (`organizer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `round_entries` ADD CONSTRAINT `round_entries_round_id_rounds_id_fk` FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `round_entries` ADD CONSTRAINT `round_entries_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rounds` ADD CONSTRAINT `rounds_game_id_games_id_fk` FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rounds` ADD CONSTRAINT `rounds_course_id_courses_id_fk` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `round_entries_user_id` ON `round_entries` (`user_id`);