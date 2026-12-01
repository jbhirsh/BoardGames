// The owner's write-up sheet (#391): on a game moved from the wishlist, with
// no write-up yet, the owner opens its card's More and taps Draft now in its
// Fill in box, the draft opens in the sheet, the owner renames its first
// section, turns a suggested tool away under the sections (Dismiss), and
// publishes it, and the open card shows it.
//
//   npm run pr-gif -- scripts/gif-scenarios/write-up.ts
//
// The page is signed in as the owner, and the API's answers are the e2e
// stubs' (e2e/games.ts): the games query answers with Lost Cities on the
// shelf, its write-up the published one once it is. It needs this change's
// box, so main's recording ("before") fails and PR GIFs leaves it out.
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
    await page.getByRole('button', { name: `More about ${GAME}` }).waitFor();
  },
  play: async (page, gif) => {
    // A pause holds the first frame for whoever watches; the click below waits for its own target.
    await page.waitForTimeout(800);
    // The box reads the draft once the card is open.
    await clickInShot(page, gif, page.getByRole('button', { name: `More about ${GAME}` }));
    // Holds the opened card in shot for the viewer; the next click waits for its button itself.
    await page.waitForTimeout(600);
    await clickInShot(page, gif, page.getByRole('button', { name: 'Draft now' }));
    const sheet = page.getByRole('dialog', { name: `Write-up: ${GAME}` });
    await sheet.waitFor();
    // The draft, and its check under the second section; then the first one's heading, renamed.
    await page.waitForTimeout(1500);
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
    // The open card shows the write-up, the box under it folded to one line,
    // brought into shot (a tap on its line, which does nothing).
    await page.getByRole('heading', { name: 'Five Expeditions' }).waitFor();
    await clickInShot(page, gif, page.getByText('Filled in: write-up published.'));
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
