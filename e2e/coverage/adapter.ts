import { expect, test } from '../fixtures';
import { prepare, settle, shoot } from '../visual';
import type { Adapter } from './generate.ts';
import type { Page } from '@playwright/test';

/**
 * A page's links are only all there once its games have loaded: the page
 * header says so with `aria-busy`, so the crawl reads no link before it ends.
 */
async function ready(page: Page): Promise<void> {
  await settle(page);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/**
 * What the coverage check's generated shots (coverage.spec.ts) need from this
 * app: its own test (which stubs the API), the themes it shoots, and its own
 * helpers to prepare, settle and shoot a page.
 */
export const adapter: Adapter<Page> & { test: typeof test } = {
  test,
  themes: ['dark', 'light'],
  prepare,
  ready,
  shoot: async (page, name) => shoot(page, name),
};
