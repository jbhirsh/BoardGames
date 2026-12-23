// What the owner's PR GIFs (scripts/gif-scenarios/) share: the owner's
// session with the API's answers by operation, and taps made as a person
// would make them, the page scrolled first, over the middle of the screen, when the
// target isn't well inside the window (the recording is of the window).
import type { Locator, Page } from '@playwright/test';
import { operation } from './gif-setup.ts';
import type { Gif } from './gif-types.ts';

/** A GraphQL answer, as the page's fetch reads it. */
const answer = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ data }),
});

/** The edit sheet's two reads with nothing in them: no write-up draft, and no Fill in run. */
export const IDLE_SHEET = {
  WriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
};

/**
 * Signs the page in as the owner, with nothing waiting in the queue, and
 * answers each operation `answers` names with the data it returns for the
 * operation's variables; the rest go on to the setup module's stubs.
 */
export async function asOwner(
  page: Pick<Page, 'route'>,
  answers: Record<string, (variables: Record<string, unknown>) => unknown>,
): Promise<void> {
  const all: typeof answers = {
    Session: () => ({ session: { admin: true } }),
    PendingSuggestions: () => ({ pendingSuggestions: [] }),
    ...answers,
  };
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) => {
      const op = operation(route.request());
      const reply = op && Object.hasOwn(all, op.name) ? all[op.name] : undefined;
      return reply ? route.fulfill(answer(reply(op!.variables))) : route.fallback();
    },
  );
}

/** Room left above a target, and below it (the phone's bar along the bottom), for the pointer and the page to read. */
const TOP = 60;
const BOTTOM = 120;

/**
 * Scrolls like a person, the wheel turned over the middle of the screen, until
 * `target` sits near the middle, when it isn't already well inside the window
 * (the recording is of the window, so a pointer sent below it is out of shot).
 * A target that stays put as the page scrolls (the phone's bar along the
 * bottom, a sticky header) is in the window if it is anywhere in it, so it is
 * left alone. The dialog's own controls are fixed, so they never come here.
 */
async function scrollIntoShot(page: Page, gif: Gif, target: Locator) {
  await target.waitFor();
  const box = await target.boundingBox();
  const { width, height } = page.viewportSize()!;
  if (!box) return;
  if (box.y >= TOP && box.y + box.height <= height - BOTTOM) return;
  // As a string: this file is type-checked without the browser's types.
  const fixed = await target.evaluate<boolean, undefined>(`(el) => {
    for (let at = el; at; at = at.parentElement) {
      const { position } = getComputedStyle(at);
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  }`);
  if (fixed && box.y >= 0 && box.y + box.height <= height) return;
  await gif.glide(page, { x: width / 2, y: height / 2 });
  await gif.scroll(page, Math.round(box.y + box.height / 2 - height / 2));
  await stopsMoving(page, target);
}

/**
 * Waits, a frame at a time, until `target` has stopped moving, with all of it
 * in the window. The pointer is aimed at where the target is when a move
 * starts, so a page still settling (a scroll, a footer re-flowing as the votes
 * arrive) would have the click land beside it. (A string, as above.)
 */
async function stopsMoving(page: Page, target: Locator) {
  const handle = await target.elementHandle();
  await page.waitForFunction(
    `(el) => {
      const { top, bottom } = el.getBoundingClientRect();
      const still = top === el.__shotTop;
      el.__shotTop = top;
      return still && top >= 0 && bottom <= window.innerHeight;
    }`,
    handle,
    { polling: 'raf' },
  );
}

/**
 * Taps `target` once it is in shot. The pointer glides to it at a person's
 * pace, the page is let stop moving again (a glide is half a second, in which
 * the page can still shift), and the tap is then aimed afresh and made at
 * once, with no glide of its own to shift under.
 */
export async function clickInShot(page: Page, gif: Gif, target: Locator) {
  await scrollIntoShot(page, gif, target);
  await gif.glide(page, target);
  await stopsMoving(page, target);
  await gif.click(page, target, { ms: 0 });
}

/** Opens a rules page's Rule Helper where it is closed, and waits for its tabs. */
export async function openRuleHelper(page: Page): Promise<Locator> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const group = page.getByRole('group', { name: 'Rule Helper' });
  await toggle.or(group).waitFor();
  if (await toggle.isVisible()) await toggle.click();
  await group.waitFor();
  return group;
}
