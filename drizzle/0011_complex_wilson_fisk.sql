-- Researched difficulties for the games BoardGameGeek has no weight for (sources are in the PR). WHERE on the slug, so a database without the game changes nothing.
ALTER TABLE `games` ADD `weight` real;--> statement-breakpoint
ALTER TABLE `sub_games` ADD `weight` real;--> statement-breakpoint
UPDATE `games` SET `weight` = 1.1 WHERE `id` = 'far-out-questions';--> statement-breakpoint
UPDATE `games` SET `weight` = 1 WHERE `id` = 'truth-or-dare-tower';--> statement-breakpoint
UPDATE `games` SET `weight` = 1.1 WHERE `id` = 'these-cards-will-get-you-drunk';--> statement-breakpoint
UPDATE `games` SET `weight` = 1.1 WHERE `id` = 'caroling-charades';--> statement-breakpoint
UPDATE `games` SET `weight` = 2.5 WHERE `id` = 'dungeon-crawler-carl-rpg-starter-set';--> statement-breakpoint
UPDATE `sub_games` SET `weight` = 1.2 WHERE `game_id` = 'card-deck' AND `slug` = 'president';
