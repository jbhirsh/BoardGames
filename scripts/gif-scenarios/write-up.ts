// The owner's write-up sheet (#391, #456): on a game in the collection with no
// write-up yet, the owner opens its pencil and taps Generate on the Long
// description row, the draft opens in the sheet, the owner renames its first
// section, turns a suggested tool away under the sections (Dismiss), and
// publishes it, and the row says it is written.
//
//   npm run pr-gif -- scripts/gif-scenarios/write-up.ts
//
// The page is signed in as the owner, and the API's answers are the e2e
// stubs' (e2e/games.ts): the games query answers with Lost Cities on the
// shelf, its write-up the published one once it is. It needs this change's
// sheet, so main's recording ("before") fails and PR GIFs leaves it out.
import { LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, movedAnswer, withWriteUp } from '../../e2e/games.ts';
import { asOwner, clickInShot } from '../gif-shots.ts';
import type { Scenario } from '../gif-types.ts';

const GAME = 'Lost Cities';
const ID = 'lost-cities';

export default {
  name: 'write-up',
  path: '/?v=grid&q=lost%20cities',
  // The owner's session, and the games query, which answers with the write-up once it is published.
  setup: async (page) => {
    const shelf = movedAnswer(ID, { status: 'OWNED', group: 'strat' });
    let published: Array<{ heading: string; body: string }> | null = null;
    let ideas = LOST_CITIES_IDEAS;
    await asOwner(page, {
      Games: () => (published ? withWriteUp(shelf, ID, published) : shelf),
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => ({ draftWriteUp: { sections: LOST_CITIES_DRAFT } }),
      ToolIdeas: () => ({ toolIdeas: ideas }),
      DismissToolIdea: ({ ideaId }) => {
        ideas = ideas.filter((idea) => idea.id !== ideaId);
        return { dismissToolIdea: true };
      },
      PublishWriteUp: ({ sections }) => {
        published = sections as Array<{ heading: string; body: string }>;
        return { publishWriteUp: published };
      },
    });
  },
  ready: async (page) => {
    await page.getByRole('button', { name: `Edit ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    // A pause holds the first frame for whoever watches; the click below waits for its own target.
    await page.waitForTimeout(800);
    await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${GAME}` }));
    const edit = page.getByRole('dialog', { name: `Edit ${GAME}` });
    await edit.waitFor();
    // Holds the opened sheet in shot for the viewer; the next click waits for its button itself.
    await page.waitForTimeout(800);
    await gif.click(page, edit.getByRole('button', { name: 'Generate', exact: true }));
    const sheet = page.getByRole('dialog', { name: `Write-up: ${GAME}` });
    await sheet.waitFor();
    // The draft, and its check under the second section; then the first one's heading, renamed.
    await page.waitForTimeout(1500);
    await gif.click(page, sheet.getByRole('button', { name: 'Edit' }));
    await gif.click(page, sheet.getByRole('group', { name: 'Section 1' }).getByLabel('Heading'));
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Five Expeditions', { delay: 150 });
    await page.waitForTimeout(800);
    // The tools Claude suggested, under the sections: the first turned away.
    await clickInShot(page, gif, sheet.getByRole('button', { name: 'Dismiss: Expedition tracker' }));
    await page.waitForTimeout(1200);
    await gif.click(page, sheet.getByRole('button', { name: 'Publish' }));
    await sheet.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1000);
    // The sheet's row says it is written.
    await edit.getByText('Written').waitFor();
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
