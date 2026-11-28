-- Container's 2026 edition (BGG 453740) lists no honours of its own, so it
-- shows the 2007 original's (BGG 26990), as Dominion's second edition does
-- (api/_resolvers/games.ts). Only a row already there is changed: a database
-- without Container (a fresh one, or a preview's) is left as it is, and the
-- build's bgg-refresh then fetches 26990, which has no row yet (production's
-- only: a preview's build skips the refresh, so it shows the lent honours only
-- if its database already holds a 26990 row).
UPDATE `bgg_info` SET `honours_from` = 26990 WHERE `bgg_id` = 453740;
