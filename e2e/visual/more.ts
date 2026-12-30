// The rest of the app’s states.
import type { Page } from '@playwright/test';
import { expect, stubOperation, refusal, CHAT_ANSWER, openSetup } from '../fixtures';
import { GAMES_WHO_WON, withHogwartsCard } from '../cards';
import { TIMER_START, answer, gamesFail, collectionIn, firstPageDrawn, saveKingdom, type Scenario } from './kit';
import { square, fill, totals, showResults, sheet } from '../scoreSheet';
import { saveAzul } from '../azul';

/** Hogwarts Battle's How to play, the card at the top of the screen. */
async function openHowToPlayCard(page: Page): Promise<void> {
  await page.goto('/rules/hogwarts-battle');
  await page.getByRole('button', { name: 'Rule Helper', exact: true }).click();
  const tabs = page.getByRole('group', { name: 'Rule Helper' });
  await tabs.getByRole('button', { name: 'How to play', exact: true }).click();
  await page
    .getByRole('region', { name: 'Rule Helper' })
    .evaluate((card) => card.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

/** Bananagrams' rules page with its word checker open. */
async function openWordChecker(page: Page): Promise<void> {
  await page.goto('/rules/bananagrams');
  await page.getByRole('button', { name: 'Word Checker', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Word Checker' })).toBeVisible();
}

/** How many are playing at a Card Deck table (the deck's, or `card-deck.<game>`), saved before the page opens. */
async function saveCount(page: Page, key: string, players: number): Promise<void> {
  await page.addInitScript(
    ([k, value]) => localStorage.setItem(k, value),
    [`gameroom:players:${key}`, JSON.stringify({ players, part: null })],
  );
}

/** Catan's three players started, the first one a city up. */
async function openCatan(page: Page): Promise<void> {
  await page.goto('/score/catan');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Add a city for Player 1' }).click();
}

/** Love Letter with four named players, saved, then the given taps. */
async function openLoveLetter(page: Page, taps: string[]): Promise<void> {
  await page.goto('/score/love-letter');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Add player' }).click();
  for (const [i, name] of ['Ana', 'Ben', 'Cy', 'Di'].entries())
    await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  for (const tap of taps) await page.getByRole('button', { name: tap }).click();
}

/** Cards Against Humanity for four, a round in and the next winner picked, with End game under them. */
async function openWhoWon(page: Page): Promise<void> {
  await stubOperation(page, 'Games', () => GAMES_WHO_WON);
  await page.goto('/score/cards-against-humanity');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // No setup card, so it opens on two.
  await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Add player' }).click();
  for (const [i, name] of ['Ana', 'Ben', 'Cy', 'Di'].entries())
    await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  const won = page.getByRole('group', { name: 'Who won the black card?' });
  await won.getByRole('button', { name: 'Ben' }).click();
  await page.getByRole('button', { name: 'Add round 1' }).click();
  await won.getByRole('button', { name: 'Cy' }).click();
  await expect(page.getByRole('button', { name: 'End game' })).toBeVisible();
}

/** The owner on a score pad (#627): her browser and session, LogPlay answering `logged`, the clock held. */
async function ownerPad(page: Page, logged: unknown): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'LogPlay', () => logged);
  await page.clock.install({ time: TIMER_START });
}

/** A route still answers while the context is offline: this cuts the play's save off as the network would. */
async function cutOffSaves(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      (route.request().postDataJSON() as { operationName?: string } | null)?.operationName === 'LogPlay'
        ? route.abort('internetdisconnected')
        : route.fallback(),
  );
}

/**
 * Stops the saved line's fade (SAVED_LINE_MS) from starting. Otherwise the keyboard walk, run
 * after the shot, can lose Undo on a slow runner.
 */
async function keepSavedLine(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, ms?: number) => (ms === 3000 ? 0 : later(run, ms))) as typeof setTimeout;
  });
}

/** Ana's winning token, with the clock stopped first, so the saved line can't fade before its shot. */
async function winHeld(page: Page): Promise<void> {
  await page.clock.pauseAt(new Date(TIMER_START.getTime() + 3_600_000));
  await page.getByRole('button', { name: 'Set Ana to 4 tokens' }).click();
}

/** Analyze Me with Ana, Ben and Cy, saved, then the given taps. */
async function openAnalyzeMe(page: Page, taps: string[]): Promise<void> {
  await page.goto('/score/analyze-me');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
  await page.getByRole('button', { name: 'Start' }).click();
  for (const tap of taps) await page.getByRole('button', { name: tap }).click();
}

/** Taboo for Owls and Team 2: a turn each, then (`won`) the game's last, ending 7 to 3. */
async function playTaboo(page: Page, won: boolean): Promise<void> {
  await page.goto('/score/taboo');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByLabel('Team 1 name').fill('Owls');
  if (won) for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer turns' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const guess = async (n: number) => {
    for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'More Guessed' }).click();
  };
  await guess(won ? 7 : 5);
  await page.getByRole('button', { name: /^End turn/ }).click();
  await guess(won ? 3 : 4);
  if (won) await page.getByRole('button', { name: /^End turn/ }).click();
}

/** Answers every dictionary lookup with one English noun sense. */
async function stubDefinition(page: Page, definition: string): Promise<void> {
  const body = JSON.stringify({ en: [{ partOfSpeech: 'Noun', language: 'English', definitions: [{ definition }] }] });
  await page.route('https://en.wiktionary.org/api/rest_v1/page/definition/*', (route) =>
    route.fulfill({ contentType: 'application/json', body }),
  );
}

/** The rest of the app's states. */
export const MORE: Scenario[] = [
  {
    name: 'wishlist',
    open: async (page) => {
      await page.goto('/?c=want');
      await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
    },
  },
  {
    // A row with votes: its heart holds the count, as wide as the arrow below it.
    name: 'wishlist-votes',
    open: async (page) => {
      await page.goto('/?c=want');
      const heart = page.getByRole('button', { name: /Vote for Splendor.*3 votes/ });
      await expect(heart).toBeEnabled();
      await heart.scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'wishlist-vote-failed',
    open: async (page) => {
      await stubOperation(page, 'Vote', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/?c=want');
      await page.getByRole('button', { name: /Vote for Splendor.*3 votes/ }).click();
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wish-votes-failed',
    open: async (page) => {
      await stubOperation(page, 'WishlistVotes', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await page.goto('/wish/splendor');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wish-failed',
    open: async (page) => {
      await gamesFail(page);
      await page.goto('/wish/splendor');
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'wishlist-grid',
    open: async (page) => {
      await page.goto('/?c=want&v=grid');
      await expect(page.getByRole('heading', { level: 2, name: 'Wishlist' })).toBeVisible();
    },
  },
  {
    name: 'filter-open',
    open: async (page) => {
      await page.goto('/?d=60&k=strategy');
      await collectionIn(page);
      // The desktop's Keywords menu is the phone's Filters sheet.
      const phone = (page.viewportSize()?.width ?? 0) <= 520;
      if (phone) {
        await page.getByRole('button', { name: /^Filters/ }).click();
        await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
        return;
      }
      await page.getByRole('button', { name: /^Keywords/ }).click();
      await expect(
        page.getByRole('group', { name: 'Play style' }).getByRole('button', { name: 'Strategy', pressed: true }),
      ).toBeVisible();
    },
  },
  {
    // The phone has no number pad of ours (iOS's), so its shot is Filters with Players focused.
    name: 'players-pad',
    open: async (page) => {
      await page.goto('/');
      await collectionIn(page);
      const phone = (page.viewportSize()?.width ?? 0) <= 520;
      if (phone) {
        await page.getByRole('button', { name: /^Filters/ }).click();
        await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
        await page.getByRole('textbox', { name: 'Number of players' }).focus();
        return;
      }
      await page.getByRole('textbox', { name: 'Number of players' }).click();
      await expect(page.getByRole('group', { name: 'Number of players pad' })).toBeVisible();
    },
  },
  {
    name: 'no-results',
    open: async (page) => {
      await page.goto('/?q=zzzzzz');
      await expect(page.getByText('No games match your filters.')).toBeVisible();
    },
  },
  {
    name: 'random-pick',
    open: async (page) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Pick for us' }).click();
      await expect(page.getByRole('dialog', { name: /^Tonight, play/ })).toBeVisible();
    },
  },
  {
    name: 'rules-chat',
    open: async (page) => {
      await page.goto('/rules/catan');
      await page.getByRole('button', { name: 'Ask AI' }).click();
      await page.getByPlaceholder('Ask a question').fill('What happens when a 7 is rolled?');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText(CHAT_ANSWER.replace(/\*\*/g, ''), { exact: true })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'card-deck-players-popup',
    open: async (page) => {
      await page.goto('/rules/card-deck/hearts');
      await expect(page.getByRole('dialog', { name: 'How many are playing?' })).toBeVisible();
      // Wait for the rulebook behind the pop-up, hidden from the accessibility tree.
      await expect(
        page
          .getByRole('group', { name: /^Page 1 of \d+$/, includeHidden: true })
          .getByText(/\S/)
          .first(),
      ).toBeAttached({ timeout: 30_000 });
    },
  },
  {
    name: 'card-deck-overview',
    open: async (page) => {
      await page.goto('/rules/card-deck');
      await expect(page.getByRole('link', { name: /^Euchre/ })).toBeVisible();
    },
  },
  {
    name: 'card-deck-game',
    open: async (page) => {
      await saveCount(page, 'card-deck.hearts', 4);
      await page.goto('/rules/card-deck/hearts');
      await openSetup(page);
      await expect(
        page.getByRole('group', { name: 'Players' }).getByRole('button', { name: '4', exact: true }),
      ).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'house-rules',
    open: async (page) => {
      await answer(page, 'Games', withHogwartsCard());
      await openHowToPlayCard(page);
      await page.getByRole('button', { name: /^House rules/ }).click();
      await expect(page.getByText('Altered villain setup:')).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'howto-topics',
    open: async (page) => {
      await answer(page, 'Games', withHogwartsCard());
      await openHowToPlayCard(page);
      await page.getByRole('button', { name: /^Villains/ }).click();
      await expect(page.getByText('Damage stays on a villain.')).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'score-ticket-to-ride',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride');
      await page.getByRole('button', { name: 'Start' }).click();
      await expect(square(page, '1-train routes')).toBeFocused();
    },
  },
  {
    // Europe's own rows, tickets made and one missed, their sum over the keys.
    name: 'score-ticket-to-ride-europe',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride?map=europe');
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, '3-train routes', '1');
      await fill(page, '8-train routes', '1', 'Player 2');
      await fill(page, 'Destination tickets', '12+21-8');
      await expect(totals(page)).toHaveText(['41', '33']);
    },
  },
  {
    // The winner crowned, over the same sheet.
    name: 'score-ticket-to-ride-won',
    open: async (page) => {
      await page.goto('/score/ticket-to-ride?map=europe');
      await page.getByRole('button', { name: 'Start' }).click();
      await fill(page, '3-train routes', '1');
      await fill(page, '8-train routes', '1', 'Player 2');
      await showResults(page);
      await expect(page.getByText('Player 2 wins.')).toBeVisible();
    },
  },
  {
    // More players than fit across a phone, on the last one's column.
    name: 'score-7-wonders-seven',
    open: async (page) => {
      await page.goto('/score/7-wonders');
      for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Add player' }).click();
      await page.getByRole('button', { name: 'Start' }).click();
      for (const symbol of ['Tablets', 'Compasses', 'Gears']) await fill(page, symbol, '2', 'Player 7');
      await expect(totals(page).last()).toHaveText('26');
    },
  },
  {
    // A row's name tapped, for how it scores.
    name: 'score-7-wonders-row-rules',
    open: async (page) => {
      await page.goto('/score/7-wonders');
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('button', { name: 'Military, how it scores' }).click();
      await expect(page.getByRole('dialog', { name: 'Military' })).toBeVisible();
    },
  },
  {
    // What one round scores, from its name.
    name: 'score-azul-row-rules',
    open: async (page) => {
      await saveAzul(page, 3);
      await page.goto('/score/azul');
      await page.getByRole('button', { name: 'Round 1, how it scores' }).click();
      await expect(page.getByRole('dialog', { name: 'Round 1' })).toBeVisible();
    },
  },
  {
    // Every scoring Kingdom card picked, so each row and the size of the deck shows.
    name: 'score-dominion-kingdom',
    open: async (page) => {
      await saveKingdom(page, ['Gardens', 'Duke', 'Harem (Farm)', 'Mill', 'Nobles']);
      await page.goto('/score/dominion');
      await page.getByRole('button', { name: 'Start' }).click();
      for (const row of ['Provinces', 'Gardens', 'Nobles']) await fill(page, row, '1');
      await fill(page, 'Cards in your deck', '35');
      await expect(totals(page)).toHaveText(['11', '0']);
    },
  },
  {
    name: 'score-catan-setup',
    open: async (page) => {
      await page.goto('/score/catan');
      await expect(page.getByRole('heading', { name: 'Who’s settling?' })).toBeVisible();
    },
  },
  {
    name: 'score-catan',
    open: async (page) => {
      await openCatan(page);
      await expect(page.getByRole('button', { name: 'Undo: Player 1 upgraded to a city' })).toBeVisible();
    },
  },
  {
    name: 'score-catan-dice',
    open: async (page) => {
      await openCatan(page);
      await page.getByRole('radio', { name: 'Dice log' }).click();
      for (const roll of [8, 6, 5, 9, 8, 10, 7, 7])
        await page.getByRole('button', { name: `Rolled ${roll}`, exact: true }).click();
      await expect(page.getByText('7 is on a streak: twice in a row')).toBeVisible();
    },
  },
  {
    name: 'score-catan-won',
    open: async (page) => {
      await openCatan(page);
      for (const award of [/^Longest Road/, /^Largest Army/]) await page.getByRole('button', { name: award }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Add a card for Player 1' }).click();
      await expect(page.getByRole('status')).toContainText('Player 1 rules the island');
    },
  },
  {
    // A player's round: the tiles they placed on their own wall, and their floor line.
    name: 'score-azul',
    open: async (page) => {
      await saveAzul(page, 3, { tapped: true });
      await page.goto('/score/azul');
      await page.getByRole('button', { name: 'Score round 4' }).click();
      await expect(page.getByRole('group', { name: 'Round 4, Ana' })).toBeVisible();
    },
  },
  {
    // Between rounds, each round's picture the highlighted player's wall after it.
    name: 'score-azul-sheet',
    open: async (page) => {
      await saveAzul(page, 3);
      await page.goto('/score/azul');
      await sheet(page).getByRole('button', { name: /^Cy/ }).click();
      await expect(page.getByRole('img', { name: 'Cy’s wall after round 3' })).toBeVisible();
    },
  },
  {
    // A full row ended the game: the bonuses filled in, and the winner.
    name: 'score-azul-won',
    open: async (page) => {
      await saveAzul(page, 5);
      await page.goto('/score/azul');
      await expect(page.getByRole('status')).toContainText('wins');
    },
  },
  {
    name: 'score-arkham',
    open: async (page) => {
      await page.goto('/score/arkham-horror-remastered');
      await fill(page, 'Doom value', '12', 'Team score');
      await fill(page, 'Terror value', '3', 'Team score');
      await page.keyboard.press('Escape');
      await expect(totals(page)).toHaveText('9');
    },
  },
  {
    name: 'score-love-letter-setup',
    open: async (page) => {
      await page.goto('/score/love-letter');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Add player' }).click();
      await page.getByLabel('Player 1 name').fill('Ana');
    },
  },
  {
    name: 'score-love-letter',
    open: async (page) => {
      await openLoveLetter(page, ['Set Ana to 2 tokens', 'Set Ben to 1 token']);
      await expect(page.getByRole('group', { name: 'Ana has 2 of 4 tokens' })).toBeVisible();
    },
  },
  {
    name: 'score-love-letter-won',
    open: async (page) => {
      await openLoveLetter(page, ['Set Ana to 4 tokens']);
      await expect(page.getByRole('status')).toContainText('Ana wins.');
    },
  },
  {
    // The owner's pad saving its result to her play log (#627), the line held before it fades.
    name: 'score-play-saved',
    open: async (page) => {
      await ownerPad(page, { logPlay: { id: 'p' } });
      await keepSavedLine(page);
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await winHeld(page);
      await expect(page.getByText('Saved to the log')).toBeVisible();
    },
  },
  {
    name: 'score-play-offline',
    open: async (page) => {
      await ownerPad(page, { logPlay: { id: 'p' } });
      await cutOffSaves(page);
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await page.context().setOffline(true);
      await winHeld(page);
      await expect(page.getByText('Saved on this phone, sends when online')).toBeVisible();
    },
  },
  {
    name: 'score-play-failed',
    open: async (page) => {
      await ownerPad(page, refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));
      await openLoveLetter(page, ['Set Ben to 1 token']);
      await winHeld(page);
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play', 'Ana: Work', 'Ben: Social', 'Cy: Play', 'Cy: Work', 'Cy: Private']);
      await expect(page.getByRole('group', { name: 'Ana has 2 of 4 categories' })).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me-rules',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play']);
      await page.getByRole('button', { name: 'Scoring Rules' }).click();
      await expect(page.getByRole('link', { name: 'Rulebook, p.4' }).first()).toBeVisible();
    },
  },
  {
    name: 'score-analyze-me-won',
    open: async (page) => {
      await openAnalyzeMe(page, ['Ana: Play', 'Ana: Work', 'Ana: Social', 'Ana: Private']);
      await expect(page.getByRole('status')).toContainText('Ana wins.');
    },
  },
  {
    name: 'score-campaign',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await expect(page.getByText('Floor 1 is next')).toBeVisible();
    },
  },
  {
    name: 'score-campaign-floor',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /Floor 1\s*Record/ }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Yes' }).click();
      await sheet.getByRole('button', { name: 'HI ZEV!, 1 XP' }).click();
      await expect(sheet.getByRole('button', { name: 'Save floor' })).toBeVisible();
    },
  },
  {
    name: 'score-campaign-defeat',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /Floor 1\s*Record/ }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'No' }).click();
      await expect(page.getByRole('button', { name: 'Repeat Floor 1' })).toBeVisible();
    },
  },
  {
    name: 'score-campaign-benefits',
    open: async (page) => {
      await page.goto('/score/dungeon-crawler-carl-unstoppable');
      await page.getByRole('button', { name: /^Benefits/ }).click();
      await expect(page.getByRole('dialog').getByText('Spendable XP')).toBeVisible();
    },
  },
  {
    name: 'score-taboo',
    open: async (page) => {
      await playTaboo(page, false);
    },
  },
  {
    name: 'score-taboo-won',
    open: async (page) => {
      await playTaboo(page, true);
      await expect(page.getByRole('status')).toContainText('Owls won.by 4 points');
    },
  },
  {
    name: 'score-poetry-two',
    open: async (page) => {
      await page.goto('/score/poetry-for-neanderthals');
      await page.getByRole('switch', { name: 'Two players' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More 3-point phrase' }).click();
      await page.getByRole('button', { name: 'More Skipped' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await expect(page.getByLabel('Player 1: 8')).toBeVisible();
    },
  },
  {
    name: 'score-poetry-two-won',
    open: async (page) => {
      await page.goto('/score/poetry-for-neanderthals');
      await page.getByRole('switch', { name: 'Two players' }).click();
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Fewer turns' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'More 3-point phrase' }).click();
      await page.getByRole('button', { name: /^End turn/ }).click();
      await page.getByRole('button', { name: 'End the game' }).click();
      await expect(page.getByRole('status')).toContainText('Player 1 Is So-So At Make Words');
    },
  },
  { name: 'score-who-won', open: openWhoWon },
  {
    name: 'score-hearts',
    open: async (page) => {
      await page.goto('/score/card-deck/hearts');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      for (const [i, name] of ['Ana', 'Ben', 'Cy'].entries()) await page.getByLabel(`Player ${i + 1} name`).fill(name);
      await page.getByRole('button', { name: 'Start' }).click();
      await page.getByRole('spinbutton', { name: 'Ana' }).fill('13');
      await page.getByRole('spinbutton', { name: 'Ben' }).fill('9');
      await page.getByRole('spinbutton', { name: 'Cy' }).fill('4');
      await page.getByRole('button', { name: /^Add hand/ }).click();
      await expect(page.getByRole('table', { name: 'Scores by hand' })).toBeVisible();
      // Scrolling into view depends on when fonts land; the shot is always the pad's foot.
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1);
    },
  },
  {
    name: 'word-checked',
    open: async (page) => {
      await stubDefinition(page, 'A curved fruit.');
      await openWordChecker(page);
      await page.getByPlaceholder('Enter a word...').fill('banana');
      await page.getByRole('button', { name: 'Check', exact: true }).click();
      await expect(page.getByText('A curved fruit.')).toBeVisible();
    },
  },
  {
    name: 'not-found',
    open: async (page) => {
      await page.goto('/no-such-page');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
];
