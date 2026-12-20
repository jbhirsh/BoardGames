CREATE TABLE `play_players` (
	`play_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`score` real,
	`won` integer NOT NULL,
	PRIMARY KEY(`play_id`, `position`),
	FOREIGN KEY (`play_id`) REFERENCES `plays`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "play_players_position_counted" CHECK("play_players"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE `plays` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`part` text DEFAULT '' NOT NULL,
	`played_on` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `plays_game_played_on` ON `plays` (`game_id`,`played_on`);