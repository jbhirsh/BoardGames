// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import { startButtonReady } from './gif-steps.ts';
import azul from './gif-scenarios/azul-rounds.ts';

function play(side: Gif['side']) {
  const taps: string[] = [];
  const page = { getByRole: (_: string, { name }: { name: string | RegExp }) => String(name) } as unknown as Page;
  const gif = {
    side,
    clickInShot: (_page: Page, target: unknown) => Promise.resolve(void taps.push(target as string)),
    hold: () => Promise.resolve(),
  } as unknown as Gif;
  return azul.play(page, gif).then(() => taps);
}

describe('the azul-rounds scenario', () => {
  it('records the phone, dark, on Azul’s score page', () => {
    expect(azul).toMatchObject({
      name: 'azul-rounds',
      path: '/score/azul',
      viewport: { width: 402, height: 874 },
      colorScheme: 'dark',
      ready: startButtonReady,
    });
  });

  it('only starts the old pad before', async () => {
    expect(await play('before')).toEqual(['Start']);
  });

  it('scores two rounds from the tiles, then shows a player’s walls', async () => {
    expect(await play('after')).toEqual([
      'Start',
      ', row 1, column 2',
      ', row 2, column 2',
      'Next',
      ', row 1, column 4',
      'Floor space 1, minus 1',
      'Done',
      'Score round 2',
      ', row 1, column 3',
      ', row 3, column 2',
      'Next',
      'Done',
      '/^Player 1/',
    ]);
  });
});
