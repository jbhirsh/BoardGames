// Shared by the owner's PR GIFs: the owner's session, answers by operation, and
// the Rule Helper's opening. Taps in shot are the tool's `gif.clickInShot`.
import type { Locator, Page } from '@playwright/test';
import { operation } from './gif-setup.ts';
import { present } from '../shared/must.ts';

/** A GraphQL answer, as the page's fetch reads it. */
const answer = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ data }),
});

/** The edit sheet's reads with nothing in them: no write-up draft, Fill in run or cards. */
export const IDLE_SHEET = {
  WriteUpDraft: () => ({ writeUpDraft: null }),
  GameCards: () => ({ gameCards: [] }),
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
      return reply ? route.fulfill(answer(reply(present(op).variables))) : route.fallback();
    },
  );
}

/** Opens a rules page's Rule Helper where it is closed, and waits for its tabs. */
export async function openRuleHelper(page: Page): Promise<Locator> {
  const toggle = page.getByRole('button', { name: 'Rule Helper', exact: true });
  const group = page.getByRole('group', { name: 'Rule Helper' });
  await toggle.or(group).waitFor();
  if (await toggle.isVisible()) await toggle.click();
  // A phone's dock shows its tabs while down: its handle opens it.
  const handle = page.getByRole('button', { name: 'Open the Rule Helper', exact: true });
  if (await handle.isVisible()) await handle.click();
  await group.waitFor();
  return group;
}
