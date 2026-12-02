-- IF NOT EXISTS: the shared preview database may already hold this table and index, created by an earlier preview of this change; they are the same.
CREATE TABLE IF NOT EXISTS `tool_ideas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game_id` text NOT NULL,
	`name` text NOT NULL,
	`does` text NOT NULL,
	`how` text NOT NULL,
	`possible` text NOT NULL,
	`why` text NOT NULL,
	`dismissed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "tool_ideas_possible_ok" CHECK("tool_ideas"."possible" IN ('yes', 'partly'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tool_ideas_game_idx` ON `tool_ideas` (`game_id`);