-- IF NOT EXISTS: the shared preview database already holds this table, from this PR's earlier migration.
CREATE TABLE IF NOT EXISTS `campaign_starts` (
	`game_id` text PRIMARY KEY NOT NULL,
	`started_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action
);
