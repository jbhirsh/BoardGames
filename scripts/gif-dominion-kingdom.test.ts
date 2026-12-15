// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/dominion-kingdom.ts';

/** A page whose panel names every control it is asked for, and a gif that logs each tap. */
function fakes(side: 'before' | 'after') {
  const taps: string[] = [];
  const control = (name: unknown) => ({ name: String(name) });
  const panel = {
    evaluate: vi.fn(() => Promise.resolve()),
    getByRole: vi.fn((_role: string, opts: { name: unknown }) => control(opts.name)),
  };
  const heading = { waitFor: vi.fn(() => Promise.resolve()) };
  const page = {
    getByRole: vi.fn((role: string) => (role === 'heading' ? heading : panel)),
    waitForTimeout: vi.fn(() => Promise.resolve()),
  };
  const gif: Gif = {
    glide: vi.fn(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      taps.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    drag: vi.fn(),
    scroll: vi.fn(),
    side,
    origin: 'http://127.0.0.1:4192',
  };
  return { page: page as unknown as Page, gif, taps, heading };
}

describe('the Dominion Kingdom scenario', () => {
  it('opens the Dominion pad and waits for the Kingdom panel', async () => {
    const { page, heading } = fakes('after');
    expect(scenario.path).toBe('/score/dominion');
    await scenario.ready?.(page);
    expect(heading.waitFor).toHaveBeenCalled();
  });

  it('deals, sorts, shows both descriptions, picks a card and clears, on the after side', async () => {
    const { page, gif, taps } = fakes('after');
    await scenario.play(page, gif);
    expect(taps).toEqual([
      'Random 10',
      String(/^Even costs/),
      'Sort',
      'Cost, low to high',
      'Long description',
      'Short description',
      String(/^Cellar/),
      'Clear choices',
    ]);
  });

  it('only holds the old panel on the before side', async () => {
    const { page, gif, taps } = fakes('before');
    await scenario.play(page, gif);
    expect(taps).toEqual([]);
  });
});
