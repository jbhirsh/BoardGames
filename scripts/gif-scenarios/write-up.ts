// The owner's write-up sheet (#391, #456): Generate, rename a section, publish,
// then dismiss a suggested tool.
//
//   npm run pr-gif -- scripts/gif-scenarios/write-up.ts
//
// Owner-signed-in, e2e stubs, Lost Cities without a write-up.
import { LOST_CITIES_DRAFT, LOST_CITIES_IDEAS, movedAnswer, withWriteUp } from '../../e2e/games.ts';
import { asOwner, clickInShot, IDLE_SHEET } from '../gif-shots.ts';
import { openEditSheet, waitForEditButton } from '../gif-steps.ts';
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
      ...IDLE_SHEET,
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
    await waitForEditButton(page, GAME);
  },
  play: async (page, gif) => {
    // A pause holds the first frame for whoever watches; the click below waits for its own target.
    const edit = await openEditSheet(page, gif, GAME);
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
    await gif.click(page, sheet.getByRole('button', { name: 'Publish' }));
    await sheet.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1000);
    // The sheet's row says it is written.
    await edit.getByText('Written').waitFor();
    await page.waitForTimeout(1500);
    // The tools Claude suggested, in their own sheet: the first turned away.
    await clickInShot(page, gif, edit.getByRole('button', { name: `Open the tool ideas for ${GAME}` }));
    const ideas = page.getByRole('dialog', { name: 'Ideas for tools' });
    const dismiss = ideas.getByRole('button', { name: 'Dismiss: Expedition tracker' });
    await dismiss.waitFor();
    await page.waitForTimeout(1500);
    await clickInShot(page, gif, dismiss);
    await dismiss.waitFor({ state: 'hidden' });
    await page.waitForTimeout(1500);
  },
} satisfies Scenario;
