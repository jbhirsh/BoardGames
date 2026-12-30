import type { Page } from '@playwright/test';
import { test, expect, nextOperation, stubOperation } from './fixtures';
import { coverUrl, serveCovers } from './covers';

// The owner's tools, signed in. These stubs follow the fixture's, so Playwright tries them first.

const FOUND = {
  bggId: 385761,
  name: 'Faraway',
  year: 2023,
  min: 2,
  max: 6,
  mins: 30,
  desc: 'Explore Alula backwards.',
  kw: ['card-game', 'quick-play'],
};

interface Preview {
  outcome: string;
  details?: object;
}
type PreviewStub = Preview | ((game: string) => Preview);

async function signInWithPreview(page: Page, preview: PreviewStub, pending: unknown[] = []): Promise<void> {
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: pending }));
  await stubOperation(page, 'PreviewGame', ({ game }) => {
    const { outcome, details } = typeof preview === 'function' ? preview(String(game)) : preview;
    return {
      previewGame: {
        outcome,
        details: details
          ? { year: null, img: null, weight: null, section: 'strategy', summary: null, honours: [], ...details }
          : null,
      },
    };
  });
  await stubOperation(page, 'DecideSuggestion', () => ({ decideSuggestion: { lookup: null } }));
  await stubOperation(page, 'AddGame', () => ({ addGame: { lookup: null } }));
}

test('the owner sees what BoardGameGeek found before adding a game', async ({ page }) => {
  await signInWithPreview(page, { outcome: 'FOUND', details: FOUND });
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');

  const looked = nextOperation(page, 'PreviewGame');
  await form.getByRole('button', { name: 'Look up' }).click();
  expect(await looked).toEqual({ game: 'Faraway' });
  await expect(form.getByText('Explore Alula backwards.')).toBeVisible();
  await expect(form.getByText('2–6 players · 30 min')).toBeVisible();

  const added = nextOperation(page, 'AddGame');
  await form.getByRole('button', { name: 'Add to wishlist' }).click();
  expect(await added).toMatchObject({
    game: 'Faraway',
    details: { bggId: 385761, mins: 30 },
  });
  await expect(form.getByRole('status')).toHaveText('Faraway is on the wishlist.');
});

test('the owner is told on the form when BoardGameGeek has no match, and can add it anyway', async ({ page }) => {
  await signInWithPreview(page, { outcome: 'NO_MATCH' });
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Magical Athlete');
  await form.getByRole('button', { name: 'Look up' }).click();
  await expect(form.getByText(/BoardGameGeek had no match for “Magical Athlete”/)).toBeVisible();

  const added = nextOperation(page, 'AddGame');
  await form.getByRole('button', { name: 'Add anyway' }).click();
  expect(await added).toMatchObject({ game: 'Magical Athlete', details: null });
  await expect(form.getByRole('status')).toHaveText('Magical Athlete is on the wishlist.');
});

test('the owner corrects a misspelt suggestion, sees what BoardGameGeek has for it, and approves it', async ({
  page,
}) => {
  const ARKHAM = {
    bggId: 15987,
    name: 'Arkham Horror',
    year: 2005,
    min: 1,
    max: 8,
    mins: 240,
    desc: 'Investigate the mysteries of Arkham.',
    kw: ['cooperative', 'thematic'],
  };
  const byName: Record<string, Preview> = {
    Faraway: { outcome: 'FOUND', details: FOUND },
    'Arkham Horror': { outcome: 'FOUND', details: ARKHAM },
  };
  await signInWithPreview(page, (game: string) => byName[game] ?? { outcome: 'NO_MATCH' }, [
    { id: 'sug-0e2efar00001', game: 'Faraway', name: 'Sam', note: '' },
    { id: 'sug-0e2earkh0001', game: 'Arkham Horry', name: 'Robin', note: 'Spooky' },
  ]);
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const queue = page.getByRole('region', { name: 'Owner tools' });

  // Each suggestion is looked up as the queue loads, in turn: one found, one a miss.
  await expect(queue.getByText('Explore Alula backwards.')).toBeVisible();
  await expect(queue.getByText(/BoardGameGeek had no match for “Arkham Horry”/)).toBeVisible();

  const approvedFaraway = nextOperation(page, 'DecideSuggestion');
  await queue.getByRole('button', { name: 'Approve Faraway' }).click();
  expect(await approvedFaraway).toEqual({
    decision: 'APPROVE',
    id: 'sug-0e2efar00001',
    details: {
      bggId: 385761,
      year: 2023,
      min: 2,
      max: 6,
      mins: 30,
      desc: 'Explore Alula backwards.',
      kw: ['card-game', 'quick-play'],
      section: 'strategy',
    },
  });
  await expect(queue.getByRole('textbox', { name: "Game name for Sam's suggestion “Faraway”" })).toBeHidden();

  const name = queue.getByRole('textbox', { name: "Game name for Robin's suggestion “Arkham Horry”" });
  await expect(name).toHaveValue('Arkham Horry');
  await name.fill('Arkham Horror');
  await expect(queue.getByText(/had no match/)).toBeHidden();
  const looked = nextOperation(page, 'PreviewGame');
  await queue.getByRole('button', { name: "Look up the name for Robin's suggestion “Arkham Horry”" }).click();
  expect(await looked).toEqual({ game: 'Arkham Horror' });
  await expect(queue.getByText('Investigate the mysteries of Arkham.')).toBeVisible();
  await expect(queue.getByText('1–8 players · 4 hrs')).toBeVisible();

  const approved = nextOperation(page, 'DecideSuggestion');
  // Approve is named by the corrected name now.
  await queue.getByRole('button', { name: 'Approve Arkham Horror' }).click();
  expect(await approved).toEqual({
    decision: 'APPROVE',
    id: 'sug-0e2earkh0001',
    game: 'Arkham Horror',
    details: {
      bggId: 15987,
      year: 2005,
      min: 1,
      max: 8,
      mins: 240,
      desc: 'Investigate the mysteries of Arkham.',
      kw: ['cooperative', 'thematic'],
      section: 'strategy',
    },
  });
  await expect(queue.getByText('Nothing waiting.')).toBeVisible();
});

// The box art picker (#408): pick an edition, frame it, send with add or approval. Thumbnails
// are same-origin stand-ins.
const EDITIONS = [
  { imageId: 11, thumbnail: coverUrl('wide', 0), name: 'Faraway', year: 2023, main: true },
  { imageId: 12, thumbnail: coverUrl('tall', 1), name: 'Faraway, second printing', year: 2024, main: false },
  { imageId: 13, thumbnail: coverUrl('square', 2), name: 'Faraway, deluxe', year: null, main: false },
];

test('the owner picks a cover for a new game, frames it, and adds the game with it', async ({ page }) => {
  await signInWithPreview(page, { outcome: 'FOUND', details: FOUND });
  await stubOperation(page, 'BoxArtCovers', () => ({ boxArtCovers: { outcome: 'found', covers: EDITIONS } }));
  await serveCovers(page);
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');
  await form.getByRole('button', { name: 'Look up' }).click();

  // The main image first, labelled; nothing picked until the owner picks.
  await form.getByRole('button', { name: 'Change box art for Faraway' }).click();
  const art = page.getByRole('dialog', { name: 'Box art' });
  const covers = art.getByRole('radiogroup', { name: 'Box art for Faraway' }).getByRole('radio');
  await expect(covers).toHaveCount(3);
  await expect(covers.first()).toHaveAccessibleName('Faraway (2023), the main image');
  await expect(art.getByRole('slider')).toHaveCount(0);

  await art.getByRole('radio', { name: 'Faraway, second printing (2024)' }).check();
  const preview = art.getByRole('slider', { name: 'Frame the box art for Faraway' });
  // The picture is shown once its size is known, filling the square.
  await expect(preview.getByRole('presentation')).toBeVisible();
  await expect(preview).toHaveAttribute('aria-valuetext', /^Zoom 100% of filling the square/);
  await art.getByRole('button', { name: 'Zoom in' }).click();
  await expect(preview).toHaveAttribute('aria-valuetext', /^Zoom 120% /);
  await preview.press('ArrowLeft');
  await preview.press('ArrowDown');
  await art.getByRole('button', { name: 'Done' }).click();

  const added = nextOperation(page, 'AddGame');
  await form.getByRole('button', { name: 'Add to wishlist' }).click();
  const sent = await added;
  expect(sent).toMatchObject({ game: 'Faraway', art: { imageId: 12, zoom: 0.6 } });
  const { x, y } = (sent as { art: { x: number; y: number } }).art;
  expect([x, y].every((v) => v >= 0 && v <= 1)).toBe(true);
  await expect(form.getByRole('status')).toHaveText('Faraway is on the wishlist.');
});

test('a game is added with no art at all when no cover was picked, and says when there is nothing to pick', async ({
  page,
}) => {
  await signInWithPreview(page, { outcome: 'FOUND', details: FOUND });
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const form = page.getByRole('form', { name: 'Add a game' });
  await form.getByLabel('Game').fill('Faraway');
  await form.getByRole('button', { name: 'Look up' }).click();
  await form.getByRole('button', { name: 'Change box art for Faraway' }).click();
  const art = page.getByRole('dialog', { name: 'Box art' });
  await expect(art.getByText(/No English covers on BoardGameGeek, so Faraway keeps its main image/)).toBeVisible();
  await art.getByRole('button', { name: 'Done' }).click();

  const added = nextOperation(page, 'AddGame');
  await form.getByRole('button', { name: 'Add to wishlist' }).click();
  expect(await added).not.toHaveProperty('art');
});

test('the owner picks a cover for a suggestion before approving it, and tries the covers again after a failure', async ({
  page,
}) => {
  let answered = false;
  await signInWithPreview(page, { outcome: 'FOUND', details: FOUND }, [
    { id: 'sug-0e2efar00001', game: 'Faraway', name: 'Sam', note: '' },
  ]);
  await stubOperation(page, 'BoxArtCovers', () => {
    const was = answered;
    answered = true;
    return { boxArtCovers: was ? { outcome: 'found', covers: EDITIONS } : { outcome: 'unavailable', covers: [] } };
  });
  await serveCovers(page);
  await page.goto('/?c=want');
  await page.getByRole('button', { name: /^Open owner tools/ }).click();
  const queue = page.getByRole('region', { name: 'Owner tools' });
  await queue.getByRole('button', { name: 'Change box art for Faraway' }).click();
  const art = page.getByRole('dialog', { name: 'Box art' });
  await expect(art.getByText(/^BoardGameGeek didn’t answer\.$/)).toBeVisible();
  await art.getByRole('button', { name: 'Try again' }).click();
  await art.getByRole('radio', { name: 'Faraway, deluxe' }).check();
  await expect(art.getByRole('slider').getByRole('presentation')).toBeVisible();
  await art.getByRole('button', { name: 'Done' }).click();

  const approved = nextOperation(page, 'DecideSuggestion');
  await queue.getByRole('button', { name: 'Approve Faraway' }).click();
  expect(await approved).toMatchObject({
    decision: 'APPROVE',
    id: 'sug-0e2efar00001',
    art: { imageId: 13, zoom: 0.5 },
  });
});
