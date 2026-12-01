CREATE TABLE `write_up_drafts` (
	`game_id` text PRIMARY KEY NOT NULL,
	`sections` text NOT NULL,
	`unsourced` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action
);
