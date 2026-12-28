CREATE TABLE `score_pictures` (
	`name` text PRIMARY KEY NOT NULL,
	`image` text NOT NULL,
	`dark` text,
	`framed` integer DEFAULT false NOT NULL
);
