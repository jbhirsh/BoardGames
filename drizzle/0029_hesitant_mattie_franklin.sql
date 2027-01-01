CREATE TABLE `poll_images` (
	`poll_id` text PRIMARY KEY NOT NULL,
	`jpeg` blob NOT NULL,
	FOREIGN KEY (`poll_id`) REFERENCES `polls`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `polls` ADD `filters` text;