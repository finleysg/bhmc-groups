CREATE TABLE `hole_scores` (
	`card_id` char(36) NOT NULL,
	`hole` int NOT NULL,
	`status` enum('strokes','pickup','unplayed') NOT NULL,
	`strokes` int,
	`version` int NOT NULL,
	CONSTRAINT `hole_scores_card_id_hole_pk` PRIMARY KEY(`card_id`,`hole`)
);
--> statement-breakpoint
CREATE TABLE `score_changes` (
	`id` char(36) NOT NULL,
	`card_id` char(36) NOT NULL,
	`hole` int NOT NULL,
	`status` enum('strokes','pickup','unplayed') NOT NULL,
	`strokes` int,
	`version` int NOT NULL,
	`changed_by` char(36) NOT NULL,
	`by_organizer` boolean NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `score_changes_id` PRIMARY KEY(`id`),
	CONSTRAINT `score_changes_card_id_hole_version` UNIQUE(`card_id`,`hole`,`version`)
);
--> statement-breakpoint
CREATE TABLE `scorecards` (
	`id` char(36) NOT NULL,
	`entry_id` char(36) NOT NULL,
	CONSTRAINT `scorecards_id` PRIMARY KEY(`id`),
	CONSTRAINT `scorecards_entry_id_unique` UNIQUE(`entry_id`)
);
--> statement-breakpoint
ALTER TABLE `hole_scores` ADD CONSTRAINT `hole_scores_card_id_scorecards_id_fk` FOREIGN KEY (`card_id`) REFERENCES `scorecards`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `score_changes` ADD CONSTRAINT `score_changes_card_id_scorecards_id_fk` FOREIGN KEY (`card_id`) REFERENCES `scorecards`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `score_changes` ADD CONSTRAINT `score_changes_changed_by_users_id_fk` FOREIGN KEY (`changed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `scorecards` ADD CONSTRAINT `scorecards_entry_id_round_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `round_entries`(`id`) ON DELETE cascade ON UPDATE no action;