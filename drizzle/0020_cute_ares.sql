CREATE TABLE `game_cards` (
	`game_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`body` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`game_id`, `kind`),
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "game_cards_kind_ok" CHECK("game_cards"."kind" IN ('setup', 'scoring', 'calculator')),
	CONSTRAINT "game_cards_status_ok" CHECK("game_cards"."status" IN ('draft', 'approved'))
);
