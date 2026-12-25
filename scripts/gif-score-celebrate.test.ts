// @vitest-environment node
import type { Page } from '@playwright/test';
import { describe, expect, it, vi } from 'vitest';
import scenario from './gif-scenarios/score-celebrate.ts';
import type { Gif } from './gif-types.ts';

// The shared tap scrolls, glides and waits for stillness: here it only taps.
vi.mock('./gif-shots.ts', () => ({
  clickInShot: (page: Page, gif: Gif, target: unknown) => gif.click(page, target as never),
}));

/** A page whose every locator records the names it was asked for. */
function fakes(side: 'before' | 'after') {
  const taps: string[] = [];
  const waited: string[] = [];
  const locator = (name: string) => ({
    name,
    waitFor: async () => {
      waited.push(name);
    },
    last: () => locator(name),
  });
  const page = {
    getByRole: (_role: string, options: { name: string | RegExp }) => locator(String(options.name)),
    getByText: (text: string) => locator(text),
    waitForTimeout: vi.fn(async () => {}),
  } as unknown as Page;
  const gif = {
    side,
    click: async (_page: Page, target: { name: string }) => {
      taps.push(target.name);
    },
  } as unknown as Gif;
  return { page, gif, taps, waited };
}

describe('the score-celebrate scenario', () => {
  it('waits for the Start button', async () => {
    const { page, waited } = fakes('after');
    await scenario.ready!(page);
    expect(waited).toEqual(['Start']);
  });

  it('wins a game, then taps the winner panel', async () => {
    const { page, gif, taps } = fakes('after');
    await scenario.play(page, gif);
    expect(taps.at(-1)).toBe('Celebrate again');
    expect(taps).toHaveLength(3);
  });

  it("only holds the result on the before side, as main's panel has nothing to tap", async () => {
    const { page, gif, taps } = fakes('before');
    await scenario.play(page, gif);
    expect(taps).not.toContain('Celebrate again');
  });
});
