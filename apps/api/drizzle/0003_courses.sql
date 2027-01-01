CREATE TABLE `courses` (
	`id` char(36) NOT NULL,
	`group_id` char(36) NOT NULL,
	`name` varchar(60) NOT NULL,
	`time_zone` varchar(40) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `courses_id` PRIMARY KEY(`id`),
	CONSTRAINT `courses_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `holes` (
	`rating_set_id` char(36) NOT NULL,
	`number` int NOT NULL,
	`par` int NOT NULL,
	`stroke_index` int NOT NULL,
	CONSTRAINT `holes_rating_set_id_number_pk` PRIMARY KEY(`rating_set_id`,`number`),
	CONSTRAINT `holes_rating_set_id_stroke_index` UNIQUE(`rating_set_id`,`stroke_index`)
);
--> statement-breakpoint
CREATE TABLE `rating_sets` (
	`id` char(36) NOT NULL,
	`tee_id` char(36) NOT NULL,
	`position` int NOT NULL,
	`name` varchar(30) NOT NULL,
	`course_rating` decimal(3,1) NOT NULL,
	`slope` int NOT NULL,
	CONSTRAINT `rating_sets_id` PRIMARY KEY(`id`),
	CONSTRAINT `rating_sets_tee_id_position` UNIQUE(`tee_id`,`position`)
);
--> statement-breakpoint
CREATE TABLE `tees` (
	`id` char(36) NOT NULL,
	`course_id` char(36) NOT NULL,
	`position` int NOT NULL,
	`name` varchar(30) NOT NULL,
	CONSTRAINT `tees_id` PRIMARY KEY(`id`),
	CONSTRAINT `tees_course_id_position` UNIQUE(`course_id`,`position`)
);
--> statement-breakpoint
ALTER TABLE `courses` ADD CONSTRAINT `courses_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `holes` ADD CONSTRAINT `holes_rating_set_id_rating_sets_id_fk` FOREIGN KEY (`rating_set_id`) REFERENCES `rating_sets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rating_sets` ADD CONSTRAINT `rating_sets_tee_id_tees_id_fk` FOREIGN KEY (`tee_id`) REFERENCES `tees`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tees` ADD CONSTRAINT `tees_course_id_courses_id_fk` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE cascade ON UPDATE no action;