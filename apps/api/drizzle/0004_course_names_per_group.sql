ALTER TABLE `courses` DROP INDEX `courses_name_unique`;--> statement-breakpoint
ALTER TABLE `courses` ADD `city` varchar(60) NOT NULL;--> statement-breakpoint
ALTER TABLE `courses` ADD `state` char(2) NOT NULL;--> statement-breakpoint
ALTER TABLE `courses` ADD CONSTRAINT `courses_group_id_name` UNIQUE(`group_id`,`name`);