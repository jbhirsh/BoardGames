PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tool_ideas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game_id` text NOT NULL,
	`name` text NOT NULL,
	`does` text NOT NULL,
	`how` text NOT NULL,
	`why` text NOT NULL,
	`dismissed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_tool_ideas`("id", "game_id", "name", "does", "how", "why", "dismissed", "created_at") SELECT "id", "game_id", "name", "does", "how", "why", "dismissed", "created_at" FROM `tool_ideas`;--> statement-breakpoint
DROP TABLE `tool_ideas`;--> statement-breakpoint
ALTER TABLE `__new_tool_ideas` RENAME TO `tool_ideas`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `tool_ideas_game_idx` ON `tool_ideas` (`game_id`);