// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import names from './gif-scenarios/remembered-names.ts';

// scripts/gif-scenarios/remembered-names.ts, against fakes that log what it does.

type Named = { name: string };

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options: Named) => locator(log, `${name} > ${role} ${options.name}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const page = {
    addInitScript: vi.fn((script: (list: string[]) => void, arg: string[]) => {
      log.push(['init', arg]);
      script(arg);
      return Promise.resolve();
    }),
    getByRole: (role: string, options: Named) => locator(log, `${role} ${options.name}`),
    getByLabel: (label: string) => locator(log, `label ${label}`),
    keyboard: {
      press: (key: string) => {
        log.push(['press', key]);
        return Promise.resolve();
      },
      type: (text: string, options: { delay: number }) => {
        log.push(['type', text, options.delay]);
        return Promise.resolve();
      },
    },
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as Named).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the remembered-names scenario', () => {
  it("records the phone, dark, on 7 Wonders' setup", () => {
    expect(names.name).toBe('remembered-names');
    expect(names.path).toBe('/score/7-wonders');
    expect(names.viewport).toEqual({ width: 402, height: 874 });
    expect(names.colorScheme).toBe('dark');
  });

  it('saves the names before the page opens, and waits for the first box', async () => {
    const { page, log } = fakes();
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => stored.set(k, v) });
    await names.setup(page);
    vi.unstubAllGlobals();
    expect(JSON.parse(stored.get('gameroom:player-names')!)).toEqual(['Priya', 'Leo', 'Maya', 'Ben', 'Sam']);
    await names.ready(page);
    expect(log.at(-1)).toEqual(['waitFor', 'label Player 1 name']);
  });

  it('picks a name from the list, narrows it by typing, picks again and starts', async () => {
    const { page, gif, log } = fakes();
    await names.play(page, gif);
    const list = 'group Recent players';
    expect(log).toEqual([
      ['click', 'label Player 1 name'],
      ['waitFor', list],
      ['click', `${list} > button Priya`],
      ['click', 'label Player 2 name'],
      ['waitFor', list],
      ['press', 'ControlOrMeta+a'],
      ['type', 'M', 250],
      ['click', `${list} > button Maya`],
      ['click', 'button Start'],
      ['waitFor', 'table Scores by category'],
    ]);
  });
});
