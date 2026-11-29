-- #290's part 4 (#376): the collection's columns on games, and its games inside
-- games and rulebooks as tables of their own. Only ADD COLUMN on games, with no
-- CHECK (one makes drizzle-kit rebuild the table, and that migration fails).
-- Code already deployed may error for a minute or two while this deploys: the
-- owner, the only visitor, accepted that (#376's plan).
CREATE TABLE `rulebooks` (
	`key` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`sub_slug` text,
	`slug` text,
	`label` text,
	`position` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rulebooks_position_counted" CHECK("rulebooks"."position" >= 0)
);
--> statement-breakpoint
CREATE INDEX `rulebooks_game_id` ON `rulebooks` (`game_id`);--> statement-breakpoint
CREATE TABLE `sub_games` (
	`game_id` text NOT NULL,
	`slug` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`players` text NOT NULL,
	`min_players` integer NOT NULL,
	`max_players` integer NOT NULL,
	`dur` text NOT NULL,
	`minutes` integer NOT NULL,
	`short` text NOT NULL,
	`description` text,
	`video` text NOT NULL,
	`bgg_id` integer,
	`detail` text DEFAULT '[]' NOT NULL,
	PRIMARY KEY(`game_id`, `slug`),
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sub_games_kind_known" CHECK("sub_games"."kind" IN ('expansion', 'extension', 'version', 'card-game'))
);
--> statement-breakpoint
ALTER TABLE `games` ADD `short` text;--> statement-breakpoint
ALTER TABLE `games` ADD `bgg_summary` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `collection_group` text;--> statement-breakpoint
ALTER TABLE `games` ADD `arriving` text;--> statement-breakpoint
ALTER TABLE `games` ADD `position` integer;--> statement-breakpoint
ALTER TABLE `games` ADD `detail` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `house_rules` text DEFAULT '[]' NOT NULL;