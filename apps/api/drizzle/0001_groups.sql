CREATE TABLE `email_outbox` (
	`id` char(36) NOT NULL,
	`to` varchar(254) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`text` text NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`next_attempt_at` datetime(3),
	`sent_at` datetime(3),
	CONSTRAINT `email_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `groups` (
	`id` char(36) NOT NULL,
	`name` varchar(60) NOT NULL,
	`creator_id` char(36) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`archived_at` datetime(3),
	CONSTRAINT `groups_id` PRIMARY KEY(`id`),
	CONSTRAINT `groups_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `invitations` (
	`id` char(36) NOT NULL,
	`group_id` char(36) NOT NULL,
	`email` varchar(254) NOT NULL,
	`invited_by` char(36) NOT NULL,
	`status` enum('pending','accepted','declined','cancelled') NOT NULL DEFAULT 'pending',
	`created_at` datetime(3) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `invitations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `memberships` (
	`group_id` char(36) NOT NULL,
	`user_id` char(36) NOT NULL,
	`joined_at` datetime(3) NOT NULL,
	`ended_at` datetime(3),
	CONSTRAINT `memberships_group_id_user_id_pk` PRIMARY KEY(`group_id`,`user_id`)
);
--> statement-breakpoint
ALTER TABLE `groups` ADD CONSTRAINT `groups_creator_id_users_id_fk` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_invited_by_users_id_fk` FOREIGN KEY (`invited_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `email_outbox_next_attempt_at` ON `email_outbox` (`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `email_outbox_created_at` ON `email_outbox` (`created_at`);--> statement-breakpoint
CREATE INDEX `invitations_group_id_email` ON `invitations` (`group_id`,`email`);--> statement-breakpoint
CREATE INDEX `invitations_email_status` ON `invitations` (`email`,`status`);--> statement-breakpoint
CREATE INDEX `invitations_invited_by_created_at` ON `invitations` (`invited_by`,`created_at`);--> statement-breakpoint
CREATE INDEX `memberships_user_id_ended_at` ON `memberships` (`user_id`,`ended_at`);