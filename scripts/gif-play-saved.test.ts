// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import scenario from './gif-scenarios/play-saved.ts';

// The play-saved scenario (#627) on a fake page: sign-in, answers, taps
// and waits in order.

const shots = vi.hoisted((): { clicked: string[]; answers: Record<string, (variables: object) => unknown> } => ({
  clicked: [],
  answers: {},
}));
vi.mock('./gif-shots.ts', () => ({
  asOwner: (_page: unknown, answers: Record<string, (v: object) => unknown>) => {
    shots.answers = answers;
    return Promise.resolve();
  },
}));

function fakes() {
  const log: string[] = [];
  shots.clicked.length = 0;
  const locator = (name: string): Record<string, unknown> => ({
    name,
    last: () => locator(`${name} (last)`),
    getByRole: (role: string, options?: { name: string | RegExp }) => locator(`${name} > ${role} ${options?.name}`),
    fill: (value: string) => {
      log.push(`fill ${name} ${value}`);
      return Promise.resolve();
    },
    waitFor: () => {
      log.push(`waitFor ${name}`);
      return Promise.resolve();
    },
  });
  const scripts: Array<() => void> = [];
  const page = {
    addInitScript: (script: () => void) => {
      scripts.push(script);
      return Promise.resolve();
    },
    getByRole: (role: string, options?: { name: string | RegExp }) => locator(`${role} ${options?.name}`),
    getByLabel: (label: string) => locator(`label ${label}`),
    getByText: (text: string) => locator(`text ${text}`),
  };
  return {
    page: page as unknown as Page,
    gif: {
      hold: (ms: number) => {
        log.push(`wait ${ms}`);
        return Promise.resolve();
      },
      clickInShot: (_page: unknown, target: { name: string }) => {
        shots.clicked.push(target.name);
        return Promise.resolve();
      },
    } as unknown as Gif,
    log,
    scripts,
  };
}

describe('the play-saved scenario', () => {
  it('opens Love Letter at phone size, in a browser that was the owner’s', async () => {
    const { page, scripts } = fakes();
    expect([scenario.path, scenario.viewport]).toEqual(['/score/love-letter', { width: 402, height: 874 }]);
    await scenario.setup(page);
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => stored.set(k, v) });
    scripts.forEach((s) => s());
    vi.unstubAllGlobals();
    expect([...stored]).toEqual([['gameroom:owner', '1']]);
    expect(shots.answers.LogPlay({ play: { id: 'p1' } })).toEqual({ logPlay: { id: 'p1' } });
    expect(shots.answers.DeletePlay({})).toEqual({ deletePlay: true });
  });

  it('is ready once its Start shows', async () => {
    const { page, log } = fakes();
    await scenario.ready(page);
    expect(log).toEqual(['waitFor button Start']);
  });

  it('wins, lets the line fade, starts over, wins again and undoes it', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    expect(shots.clicked).toEqual([
      'button Start',
      'button Set Ben to 2 tokens',
      'button /^Set Ana to \\d+ tokens$/ (last)',
      'button New game',
      'dialog undefined > button Start over',
      'button Start',
      'button /^Set Ben to \\d+ tokens$/ (last)',
      'button Undo saving to the log',
    ]);
    expect(log).toEqual([
      'fill label Player 1 name Ana',
      'fill label Player 2 name Ben',
      'waitFor text Saved to the log',
      'wait 4500',
      'waitFor text Saved to the log',
      'waitFor text Taken off the log',
      'wait 4000',
    ]);
  });
});
