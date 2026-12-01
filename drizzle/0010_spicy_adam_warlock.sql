-- IF NOT EXISTS: the shared preview database already holds these three tables from this PR's first migration, whose tables are the same.
CREATE TABLE IF NOT EXISTS `poll_ballots` (
	`poll_id` text NOT NULL,
	`anon_id` text NOT NULL,
	`name` text NOT NULL,
	`picks` text NOT NULL,
	PRIMARY KEY(`poll_id`, `anon_id`),
	FOREIGN KEY (`poll_id`) REFERENCES `polls`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `poll_games` (
	`poll_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`players` text NOT NULL,
	`dur` text NOT NULL,
	`img` text,
	`awards` text NOT NULL,
	`added_by` text NOT NULL,
	PRIMARY KEY(`poll_id`, `key`),
	FOREIGN KEY (`poll_id`) REFERENCES `polls`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `polls` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`games` text NOT NULL,
	`closes_at` integer NOT NULL
);
