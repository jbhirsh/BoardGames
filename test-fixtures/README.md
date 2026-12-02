# Test fixtures, not production data

`game-room.fixture.json` is a sample collection and wishlist that the unit tests, e2e, visual
review, the GIFs and the evals render. The live site never reads it: its games are in the
database, so editing this file changes nothing on the site.
