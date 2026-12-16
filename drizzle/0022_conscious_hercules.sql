PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_game_cards` (
	`game_id` text NOT NULL,
	`part` text DEFAULT '' NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`body` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`game_id`, `part`, `kind`),
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "game_cards_kind_ok" CHECK("__new_game_cards"."kind" IN ('setup', 'scoring', 'calculator', 'howto')),
	CONSTRAINT "game_cards_status_ok" CHECK("__new_game_cards"."status" IN ('draft', 'approved'))
);
--> statement-breakpoint
INSERT INTO `__new_game_cards`("game_id", "part", "kind", "status", "body", "updated_at") SELECT "game_id", '', "kind", "status", "body", "updated_at" FROM `game_cards`;--> statement-breakpoint
DROP TABLE `game_cards`;--> statement-breakpoint
ALTER TABLE `__new_game_cards` RENAME TO `game_cards`;--> statement-breakpoint
PRAGMA foreign_keys=ON;