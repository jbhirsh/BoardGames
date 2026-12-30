// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Scenario } from './gif-types.ts';
import cards from './gif-scenarios/pick-fortune-cards.ts';
import slot from './gif-scenarios/pick-slot-machine.ts';
import spotlight from './gif-scenarios/pick-spotlight.ts';

// The three ways' scenarios on a fake page: their taps in order, on each side.

function fakes(side: Gif['side']) {
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
    return Promise.resolve();
  };
  const getByRole = (role: string, options?: { name: string }) => {
    const name = options?.name ?? role;
    const boundingBox = () => Promise.resolve({ x: 0, y: 100, width: 400, height: 400 });
    return { name, getByRole, waitFor: () => note(`waitFor ${name}`), getByTestId: () => ({ boundingBox }) };
  };
  const mouse = { down: () => note('down'), up: () => note('up') };
  const evaluate = () => Promise.resolve();
  const gif = {
    side,
    hold: () => Promise.resolve(),
    clickInShot: (_page: unknown, target: { name: string }) => note(`click ${target.name}`),
    glide: (_page: unknown, { x, y }: Point) => note(`glide ${x} ${y}`),
  };
  return { page: { getByRole, mouse, evaluate } as unknown as Page, gif: gif as unknown as Gif, log };
}

async function played(scenario: Scenario, side: Gif['side']) {
  const { page, gif, log } = fakes(side);
  await scenario.play(page, gif);
  return log;
}

describe('the Pick for us scenarios', () => {
  it('open the collection at phone size, named for their way, ready once Pick for us shows', async () => {
    expect([spotlight, slot, cards].map((s) => s.name)).toEqual([
      'pick-spotlight',
      'pick-slot-machine',
      'pick-fortune-cards',
    ]);
    const { page, gif, log } = fakes('after');
    expect([cards.path, cards.viewport]).toEqual(['/', { width: 402, height: 874 }]);
    await cards.ready!(page, gif);
    expect(log).toEqual(['waitFor Pick for us']);
  });

  it('stops the spotlight and waits for it to land', async () => {
    expect(await played(spotlight, 'after')).toEqual([
      'click Pick for us',
      'click Spotlight',
      'click Stop',
      'waitFor Spin again',
    ]);
  });

  it('flicks the slot machine and waits for it to land', async () => {
    expect(await played(slot, 'after')).toEqual([
      'click Pick for us',
      'click Slot machine',
      'glide 200 200',
      'down',
      'glide 200 400',
      'up',
      'waitFor Spin again',
    ]);
  });

  it('turns a fortune card over, deals again and turns over another', async () => {
    expect(await played(cards, 'after')).toEqual([
      'click Pick for us',
      'click Fortune cards',
      'click Flip card 2 of 5',
      'click Deal again',
      'click Flip card 4 of 5',
    ]);
  });

  it('picks twice on main, which spins to a game', async () => {
    for (const scenario of [spotlight, slot, cards])
      expect(await played(scenario, 'before')).toEqual([
        'click Pick for us',
        'waitFor Pick again',
        'click Pick again',
        'waitFor Pick again',
      ]);
  });
});
