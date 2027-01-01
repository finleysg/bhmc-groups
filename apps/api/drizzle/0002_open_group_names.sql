ALTER TABLE `groups` DROP INDEX `groups_name_unique`;--> statement-breakpoint
ALTER TABLE `groups` ADD `open_name` varchar(60) GENERATED ALWAYS AS ((if(`archived_at` is null, `name`, null))) VIRTUAL;--> statement-breakpoint
ALTER TABLE `groups` ADD CONSTRAINT `groups_open_name_unique` UNIQUE(`open_name`);