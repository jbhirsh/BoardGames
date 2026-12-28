# Test fixtures, not production data

`game-room.fixture.json` is a sample collection and wishlist that the unit tests, e2e, visual
review, the GIFs and the evals render. The live site never reads it. Its games are in the
database, so editing this file changes nothing on the site.

`score-pictures.json` is the score sheets' pictures. The tests, e2e, visual review and the GIFs draw
from it. The site reads its own copy, in the database's `score_pictures` table.
`npm run score-pictures -- preview|production` fills that table from this file. So a new picture goes
here first, then into each database.
