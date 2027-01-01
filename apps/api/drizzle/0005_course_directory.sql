CREATE TABLE `directory_courses` (
	`id` char(8) NOT NULL,
	`club_name` varchar(150) NOT NULL,
	`course_name` varchar(150) NOT NULL,
	`city` varchar(60) NOT NULL,
	`state` varchar(60) NOT NULL,
	`tees` json NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `directory_courses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `directory_usage` (
	`day` date NOT NULL,
	`who` varchar(36) NOT NULL,
	`requests` int NOT NULL,
	CONSTRAINT `directory_usage_day_who_pk` PRIMARY KEY(`day`,`who`)
);
--> statement-breakpoint
ALTER TABLE `courses` ADD `directory_id` char(8);--> statement-breakpoint
ALTER TABLE `courses` ADD CONSTRAINT `courses_directory_id_directory_courses_id_fk` FOREIGN KEY (`directory_id`) REFERENCES `directory_courses`(`id`) ON DELETE no action ON UPDATE no action;