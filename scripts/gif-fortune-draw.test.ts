// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import scenario from './gif-scenarios/fortune-draw.ts';

// The fortune-draw scenario on a fake page: its taps in order, on each side.

function fakes(side: Gif['side']) {
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
    return Promise.resolve();
  };
  const getByRole = (role: string, options?: { name: string }) => {
    const name = options?.name ?? role;
    return { name, getByRole, waitFor: () => note(`waitFor ${name}`) };
  };
  const gif = {
    side,
    hold: () => Promise.resolve(),
    clickInShot: (_page: unknown, target: { name: string }) => note(`click ${target.name}`),
  };
  return { page: { getByRole } as unknown as Page, gif: gif as unknown as Gif, log };
}

describe('the fortune-draw scenario', () => {
  it('opens the collection at phone size, ready once Pick for us shows', async () => {
    const { page, log } = fakes('after');
    expect([scenario.path, scenario.viewport]).toEqual(['/', { width: 402, height: 874 }]);
    await scenario.ready(page);
    expect(log).toEqual(['waitFor Pick for us']);
  });

  it('narrows the deal, turns a card over, deals again and turns over another', async () => {
    const { page, gif, log } = fakes('after');
    await scenario.play(page, gif);
    expect(log).toEqual([
      'click Pick for us',
      'click 4 players',
      'click Flip card 2 of 5',
      'click Deal again',
      'click Flip card 4 of 5',
    ]);
  });

  it('picks twice on main, which spins to a game', async () => {
    const { page, gif, log } = fakes('before');
    await scenario.play(page, gif);
    expect(log).toEqual(['click Pick for us', 'waitFor Pick again', 'click Pick again', 'waitFor Pick again']);
  });
});
