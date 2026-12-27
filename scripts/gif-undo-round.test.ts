// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import undo from './gif-scenarios/undo-round.ts';

function fakes(side: Gif['side']) {
  const log: string[] = [];
  /** A locator named by how it was found, which logs what is done to it. */
  const locator = (name: string): Record<string, unknown> => ({
    name,
    click: () => Promise.resolve(void log.push(`click ${name}`)),
    fill: (text: string) => Promise.resolve(void log.push(`fill ${name} ${text}`)),
    getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`),
  });
  const page = { getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`) };
  const gif = {
    side,
    clickInShot: vi.fn((_page: Page, target: Locator) => {
      log.push(`tap ${(target as unknown as { name: string }).name}`);
      return Promise.resolve();
    }),
    hold: vi.fn(() => Promise.resolve()),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the undo-round scenario', () => {
  it('records the phone, dark, on Uno’s score page', () => {
    expect([undo.path, undo.viewport, undo.colorScheme]).toEqual(['/score/uno', { width: 402, height: 874 }, 'dark']);
  });

  it('scores a round and half types the next before recording', async () => {
    const { page, log } = fakes('after');
    await undo.ready(page);
    expect(log).toEqual([
      'click button Start',
      'click button Player 1',
      'fill spinbutton Player 2 40',
      'click button Add round 1',
      'click button Player 1',
      'fill spinbutton Player 2 25',
    ]);
  });

  it('taps Undo on both sides, and answers the question only after', async () => {
    const before = fakes('before');
    await undo.play(before.page, before.gif);
    expect(before.log).toEqual(['tap button Undo last round']);
    const after = fakes('after');
    await undo.play(after.page, after.gif);
    expect(after.log).toEqual(['tap button Undo last round', 'tap button Cancel']);
  });
});
