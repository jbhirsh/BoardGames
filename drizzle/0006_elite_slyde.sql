CREATE TABLE `rulebook_text` (
	`key` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`key`) REFERENCES `rulebooks`(`key`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `games` ADD `art_path` text;--> statement-breakpoint
ALTER TABLE `games` ADD `art_hash` text;--> statement-breakpoint
ALTER TABLE `rulebooks` ADD `size` integer;--> statement-breakpoint
ALTER TABLE `rulebooks` ADD `hash` text;