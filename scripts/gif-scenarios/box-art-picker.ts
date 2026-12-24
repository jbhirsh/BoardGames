// The box art picker (#408): the owner looks up a game, picks an English-edition
// cover, zooms and frames it.
//
//   npm run pr-gif -- scripts/gif-scenarios/box-art-picker.ts
//
// Owner-signed-in, stubbed, with drawn covers (e2e/covers.ts). main lacks the
// picker, so "before" is left out.
import { coverUrl, serveCovers } from '../../e2e/covers.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Faraway';

export default {
  name: 'box-art-picker',
  path: '/?c=want&v=grid',
  setup: async (page) => {
    await serveCovers(page);
    await asOwner(page, {
      PreviewGame: () => ({
        previewGame: {
          outcome: 'FOUND',
          details: {
            bggId: 385761,
            name: GAME,
            year: 2023,
            min: 2,
            max: 6,
            mins: 30,
            desc: 'Explore Alula backwards.',
            kw: ['card-game', 'quick-play'],
            img: null,
            weight: null,
            section: 'strategy',
            summary: null,
            honours: [],
          },
        },
      }),
      BoxArtCovers: () => ({
        boxArtCovers: {
          outcome: 'found',
          covers: [
            { imageId: 11, thumbnail: coverUrl('wide', 0), name: GAME, year: 2023, main: true },
            { imageId: 12, thumbnail: coverUrl('tall', 1), name: `${GAME}, second printing`, year: 2024, main: false },
            { imageId: 13, thumbnail: coverUrl('square', 2), name: `${GAME}, deluxe`, year: null, main: false },
          ],
        },
      }),
      AddGame: () => ({ addGame: { lookup: null } }),
    });
  },
  ready: async (page) => {
    await page.getByRole('form', { name: 'Add a game' }).waitFor();
  },
  play: async (page, gif) => {
    const form = page.getByRole('form', { name: 'Add a game' });
    await page.waitForTimeout(800);
    await clickInShot(page, gif, form.getByLabel('Game'));
    await page.keyboard.type(GAME, { delay: 150 });
    await clickInShot(page, gif, form.getByRole('button', { name: 'Look up' }));
    await clickInShot(page, gif, form.getByRole('button', { name: `Change box art for ${GAME}` }));
    const sheet = page.getByRole('dialog', { name: 'Box art' });
    const strip = sheet.getByRole('radiogroup', { name: `Box art for ${GAME}` });
    await strip.waitFor();
    await page.waitForTimeout(1200);
    // Pick the tall cover: it fills the square's width and slides up and down.
    await clickInShot(page, gif, strip.getByRole('radio', { name: `${GAME}, second printing (2024)` }));
    const frame = sheet.getByRole('slider', { name: `Frame the box art for ${GAME}` });
    await frame.getByRole('presentation').waitFor();
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, sheet.getByRole('button', { name: 'Zoom in' }));
    await page.waitForTimeout(500);
    await clickInShot(page, gif, sheet.getByRole('button', { name: 'Zoom in' }));
    await page.waitForTimeout(900);
    // Drag the cover to put its top band and picture where they should be.
    const box = (await frame.boundingBox())!;
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await gif.drag(page, middle, { x: middle.x - 18, y: middle.y + 24 });
    await page.waitForTimeout(1200);
    await clickInShot(page, gif, sheet.getByRole('button', { name: 'Done' }));
    // Stop on the framed cover: the add scrolled the page, looking like the
    // picker scrolling.
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
