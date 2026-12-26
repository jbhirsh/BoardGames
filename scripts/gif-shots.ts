// Shared by the owner's PR GIFs: the owner's session, answers by operation, and
// human-like taps. Targets out of window are scrolled to mid-screen first.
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
 * Signs in as owner with an empty queue; `answers` names operations to
 * answer; others go to setup stubs.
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

/** What the checks run in the page read: this file is type-checked without the browser's types. */
type InPage = {
  parentElement: InPage | null;
  getBoundingClientRect: () => { top: number; bottom: number };
  __shotTop?: number;
};
type InPageWindow = { getComputedStyle: (el: InPage) => { position: string }; innerHeight: number };

/** Room above and below a target (phone bar) for pointer and reading. */
const TOP = 60;
const BOTTOM = 120;

/**
 * Wheel-scrolls until `target` is near the middle, unless well in-window.
 * Fixed targets (phone bar, sticky header) already in window are left alone.
 * The recording shows only the window.
 */
async function scrollIntoShot(page: Page, gif: Gif, target: Locator) {
  await target.waitFor();
  const box = await target.boundingBox();
  const { width, height } = page.viewportSize()!;
  if (!box) return;
  if (box.y >= TOP && box.y + box.height <= height - BOTTOM) return;
  const fixed = await target.evaluate((el) => {
    const { getComputedStyle } = globalThis as unknown as InPageWindow;
    for (let at: InPage | null = el as unknown as InPage; at; at = at.parentElement) {
      const { position } = getComputedStyle(at);
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  });
  if (fixed && box.y >= 0 && box.y + box.height <= height) return;
  let dy = Math.round(box.y + box.height / 2 - height / 2);
  // The recorder draws an arrow for any wheel, so an in-window target moves only as far as the page can.
  // One outside may sit in a sheet's scroller: it gets the whole wheel.
  if (box.y >= 0 && box.y + box.height <= height) {
    const room = await page.evaluate<{ up: number; down: number }>(`({
      up: window.scrollY,
      down: document.documentElement.scrollHeight - window.innerHeight - window.scrollY,
    })`);
    dy = Math.max(-room.up, Math.min(dy, room.down));
    if (dy === 0) return;
  }
  await gif.glide(page, { x: width / 2, y: height / 2 });
  await gif.scroll(page, dy);
  await stopsMoving(page, target);
}

/**
 * Waits frame by frame until `target` stops and is in-window. A still-settling
 * page would make clicks land beside it.
 */
async function stopsMoving(page: Page, target: Locator) {
  const handle = await target.elementHandle();
  await page.waitForFunction(
    (el) => {
      const at = el as unknown as InPage;
      const { top, bottom } = at.getBoundingClientRect();
      const still = top === at.__shotTop;
      at.__shotTop = top;
      return still && top >= 0 && bottom <= (globalThis as unknown as InPageWindow).innerHeight;
    },
    handle,
    { polling: 'raf' },
  );
}

/**
 * Glides to `target` once in shot, waits for the page to settle, then taps
 * afresh with no glide.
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
