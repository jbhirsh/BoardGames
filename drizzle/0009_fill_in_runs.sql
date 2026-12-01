CREATE TABLE `fill_in_runs` (
	`game_id` text PRIMARY KEY NOT NULL,
	`run_id` integer,
	`started_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action
);
