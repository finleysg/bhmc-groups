CREATE TABLE `auth_challenges` (
	`id` char(36) NOT NULL,
	`email` varchar(254) NOT NULL,
	`user_id` char(36),
	`code_digest` char(64) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`ip` varchar(45) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`consumed_at` datetime(3),
	CONSTRAINT `auth_challenges_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_digest` char(64) NOT NULL,
	`user_id` char(36) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `sessions_token_digest` PRIMARY KEY(`token_digest`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` char(36) NOT NULL,
	`email` varchar(254) NOT NULL,
	`name` varchar(100),
	`phone` char(10),
	`handicap_index` decimal(3,1),
	`share_email` boolean NOT NULL DEFAULT false,
	`share_phone` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `auth_challenges` ADD CONSTRAINT `auth_challenges_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `auth_challenges_email_created_at` ON `auth_challenges` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `auth_challenges_ip_created_at` ON `auth_challenges` (`ip`,`created_at`);--> statement-breakpoint
CREATE INDEX `auth_challenges_created_at` ON `auth_challenges` (`created_at`);--> statement-breakpoint
CREATE INDEX `sessions_expires_at` ON `sessions` (`expires_at`);