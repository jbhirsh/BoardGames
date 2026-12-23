// The cards eval's rulebooks (#517): short ones for made-up games, so a run reads a few hundred words each
// rather than whole rulebooks, and each number a check holds a draft to is written here, beside grading.ts.
// Each is a book's text as `rulebook_text` holds it: a page under its `[Page n]` marker.

/** A target for each player count, and on pages 2 to 3 a sentence cut by the page break, under running headers. */
export const LANTERN_WALK = `[Page 1]
LANTERN WALK
Lantern Walk is a game for 2 to 4 players.
Each turn you draw a lantern tile and add it to your street.
A finished street scores points equal to the number of lit windows on it.
1

[Page 2]
LANTERN WALK
SETUP
Put the moon board in the middle of the table.
With 2 players, deal 7 lantern tiles to each player. With 3 or 4 players, deal 5 lantern tiles to each player.
The player who most recently lit a candle goes first.
Then each player takes one brass key and places it beside
2

[Page 3]
LANTERN WALK
their own gate, where it stays until the first street is finished.
ENDING THE GAME
The game ends as soon as a player reaches the target score, and that player wins.
With 2 players the target is 40 points. With 3 players it is 35 points. With 4 players it is 30 points.
3`;

/** A set number of rounds, the lowest total winning. */
export const MUD_STOMP = `[Page 1]
Mud Stomp is a game for 2 to 6 players.
The game is played over exactly 7 rounds.
At the end of each round, every player writes down one point for each mud card still in their hand.
After the seventh round, add up your points. The player with the lowest total wins.`;

/** Partnerships scoring hand by hand to a target, with a counter that costs points each time it fills. */
export const TIDE_TRICKS = `[Page 1]
Tide Tricks is a card game for 4 players in two partnerships.
Before each hand, each partnership bids the number of tricks it expects to take.
A partnership that takes at least its bid scores 10 points for each trick bid.
A partnership that takes fewer tricks than its bid loses 10 points for each trick bid.
Each trick taken over the bid is called a splash and scores 1 point.

[Page 2]
Splashes are counted from hand to hand. Each time a partnership collects 5 splashes, it loses 50 points.
The first partnership to reach 300 points wins the game.`;

/** Teams, with cards of two different worths. */
export const SHOUT_IT_OUT = `[Page 1]
Shout It Out is a party game for 4 or more players in two teams.
On your turn, give clues so your team can name the word on the card before the sand timer runs out.
Each card has an easy word worth 1 point and a hard word worth 3 points.
The game ends when every player has given clues twice. The team with the most points wins.`;

/** A score sheet: four categories, each scored once at the end. */
export const FOUR_JARS = `[Page 1]
Four Jars is a game for 2 to 5 players about filling a pantry.
The game ends when the last market card is taken. Then each player scores their four jars.

[Page 2]
Honey jar: score 2 points for each honeycomb.
Jam jar: score 3 points for each pair of different berries.
Pickle jar: score 1 point for each cucumber, up to 6 points.
Salt jar: the player with the most salt scores 5 points.
The player with the most points in all wins.`;

/** No points kept: the first to hold one card of each category wins. */
export const FULL_PLATE = `[Page 1]
Full Plate is a card game for 3 to 8 players.
Every food card belongs to one of four categories: Fruit, Vegetable, Grain or Dairy.
On your turn, draw a card, then discard a card.
The first player to hold one card from every category wins the game. No points are kept.`;
