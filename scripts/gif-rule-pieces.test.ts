// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import pieces from './gif-scenarios/rule-pieces.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: string[], name: string): Record<string, unknown> {
  return {
    name,
    isVisible: () => Promise.resolve(true),
    waitFor: () => Promise.resolve(void log.push(`wait for ${name}`)),
    scrollIntoViewIfNeeded: () => Promise.resolve(void log.push(`scroll to ${name}`)),
    filter: ({ hasText }: { hasText: string }) => locator(log, hasText),
    getByRole: (role: string, options?: { name: string }) => locator(log, options?.name ?? role),
  };
}

function fakes(side: Gif['side'] = 'after') {
  const log: string[] = [];
  const gif = {
    side,
    hold: () => Promise.resolve(),
    click: (_page: Page, at: { x: number; y: number }) => Promise.resolve(void log.push(`click ${at.x},${at.y}`)),
    clickInShot: (_page: Page, target: unknown) =>
      Promise.resolve(void log.push(`click ${(target as { name: string }).name}`)),
  } as unknown as Gif;
  return { page: locator(log, 'page') as unknown as Page, gif, log };
}

describe('the rule-pieces scenario', () => {
  it("records the phone, dark, on Catan's rules, once its Rule Helper shows", async () => {
    const { page, log } = fakes();
    expect(pieces).toMatchObject({ path: '/rules/catan?p=4', colorScheme: 'dark' });
    expect(pieces.viewport).toEqual({ width: 402, height: 874 });
    await pieces.ready(page);
    expect(log).toEqual(['wait for /Rule Helper/']);
  });

  it('opens a picture, closes it on the page, and ticks the step', async () => {
    const { page, gif, log } = fakes();
    await pieces.play(page, gif);
    expect(log).toEqual([
      'click Rule Helper',
      'click Setup',
      'wait for Put the robber',
      'scroll to Put the robber',
      'click robber, show its picture',
      'click 200,120',
      'click checkbox',
    ]);
  });

  it('only shows the step before', async () => {
    const { page, gif, log } = fakes('before');
    await pieces.play(page, gif);
    expect(log).toEqual(['click Rule Helper', 'click Setup', 'wait for Put the robber', 'scroll to Put the robber']);
  });
});
