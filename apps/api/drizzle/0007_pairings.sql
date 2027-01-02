CREATE TABLE `pairings` (
	`id` char(36) NOT NULL,
	`round_id` char(36) NOT NULL,
	`starts_at` datetime(3) NOT NULL,
	CONSTRAINT `pairings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `round_entries` ADD `pairing_id` char(36);--> statement-breakpoint
ALTER TABLE `round_entries` ADD `slot` int;--> statement-breakpoint
ALTER TABLE `rounds` ADD `team_size` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `rounds` ADD `pairings_version` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `round_entries` ADD CONSTRAINT `round_entries_pairing_id_slot` UNIQUE(`pairing_id`,`slot`);--> statement-breakpoint
ALTER TABLE `pairings` ADD CONSTRAINT `pairings_round_id_rounds_id_fk` FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `pairings_round_id_starts_at` ON `pairings` (`round_id`,`starts_at`);--> statement-breakpoint
ALTER TABLE `round_entries` ADD CONSTRAINT `round_entries_pairing_id_pairings_id_fk` FOREIGN KEY (`pairing_id`) REFERENCES `pairings`(`id`) ON DELETE no action ON UPDATE no action;