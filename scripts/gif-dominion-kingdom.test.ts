// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/dominion-kingdom.ts';

/** A page whose panel names every control it is asked for, and a gif that logs each tap. */
function fakes(side: 'before' | 'after') {
  const taps: string[] = [];
  const scrolled: string[] = [];
  const control = (name: unknown) => ({
    name: String(name),
    scrollIntoViewIfNeeded: vi.fn(() => {
      scrolled.push(String(name));
      return Promise.resolve();
    }),
  });
  const panel = {
    evaluate: vi.fn(() => Promise.resolve()),
    getByRole: vi.fn((_role: string, opts: { name: unknown }) => control(opts.name)),
  };
  const heading = {
    waitFor: vi.fn(() => Promise.resolve()),
    click: vi.fn(() => Promise.resolve()),
    isVisible: vi.fn(() => Promise.resolve(true)),
    or: () => heading,
    getByRole: () => heading,
  };
  const page = {
    getByRole: vi.fn((role: string, opts: { name: unknown }) =>
      role === 'region' || opts.name === 'Setup' || opts.name === 'Rule Helper'
        ? heading
        : role === 'dialog'
          ? panel
          : control(opts.name),
    ),
  };
  const gif: Gif = {
    hold: vi.fn(() => Promise.resolve()),
    clickInShot: async (on: Page, target: Target) => {
      await gif.click(on, target);
    },
    glide: vi.fn(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      taps.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    swipe: vi.fn(),
    drag: vi.fn(),
    scroll: vi.fn(),
    side,
    origin: 'http://127.0.0.1:4192',
  };
  return { page: page as unknown as Page, gif, taps, heading, scrolled };
}

describe('the Dominion Kingdom scenario', () => {
  it('opens the setup card on Dominion and waits for it', async () => {
    const { page, heading } = fakes('after');
    expect(scenario.path).toBe('/rules/dominion?p=3');
    await scenario.ready?.(page);
    expect(heading.waitFor).toHaveBeenCalled();
  });

  it('deals, sorts, shows both descriptions, picks a card, filters to it and clears, on the after side', async () => {
    const { page, gif, taps, scrolled } = fakes('after');
    await scenario.play(page, gif);
    expect(scrolled).toEqual([String(/^Choose Kingdom cards/)]);
    expect(taps).toEqual([
      'Experienced',
      String(/^Choose Kingdom cards/),
      'View',
      'Icons',
      'Deal 10',
      String(/^Even costs/),
      'Sort',
      'Cost, low to high',
      'View',
      'Descriptions',
      'View',
      'Icons + descriptions',
      String(/^Cellar/),
      'Show only chosen cards',
      'Show only chosen cards',
      'Clear choices',
    ]);
  });

  it('only holds the setup card on the before side', async () => {
    const { page, gif, taps } = fakes('before');
    await scenario.play(page, gif);
    expect(taps).toEqual([]);
  });
});
