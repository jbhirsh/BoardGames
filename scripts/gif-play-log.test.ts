// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import scenario from './gif-scenarios/play-log.ts';

// The play-log scenario (#627) against a fake page: who it signs in as, what
// its stubs keep and answer, and the taps and fills it makes, in order.

const shots = vi.hoisted(() => ({ clicked: [] as string[], answers: {} as Record<string, (v: object) => unknown> }));
vi.mock('./gif-shots.ts', () => ({
  clickInShot: (_page: unknown, _gif: unknown, target: { name: string }) => {
    shots.clicked.push(target.name);
    return Promise.resolve();
  },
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
    first: () => locator(`${name} (first)`),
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
    getByText: (text: string) => locator(`text ${text}`),
    waitForTimeout: (ms: number) => {
      log.push(`wait ${ms}`);
      return Promise.resolve();
    },
  };
  return { page: page as unknown as Page, gif: {} as Gif, log, scripts };
}

type Play = { id: string; gameId: string; playedOn: string; createdAt: number; players: unknown[] };
const today = () => new Date().toLocaleDateString('en-CA');

describe('the play-log scenario', () => {
  it('opens the collection at phone size, in a browser that was the owner’s', async () => {
    const { page, scripts } = fakes();
    expect([scenario.path, scenario.viewport]).toEqual(['/', { width: 402, height: 874 }]);
    await scenario.setup!(page);
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => stored.set(k, v) });
    scripts.forEach((s) => s());
    vi.unstubAllGlobals();
    expect([...stored]).toEqual([['gameroom:owner', '1']]);
  });

  it('answers a log of three plays, newest first, and keeps a play it saves at the top', async () => {
    const { page } = fakes();
    await scenario.setup!(page);
    const { plays } = shots.answers.Plays({}) as { plays: Play[] };
    expect(plays.map((p) => [p.gameId, p.createdAt])).toEqual([
      ['catan', 10],
      ['azul', 9],
      ['catan', 8],
    ]);
    const ago = (p: Play) => Math.round((Date.parse(today()) - Date.parse(p.playedOn)) / 86_400_000);
    expect(plays.map(ago)).toEqual([5, 9, 30]);
    expect(plays.every((p) => /^00000000-0000-4000-8000-00000000000\d$/.test(p.id))).toBe(true);
    expect(shots.answers.LastPlays({})).toEqual({
      lastPlays: [{ gameId: 'catan', playedOn: plays[0].playedOn, count: 2 }],
    });
    const fresh = { id: 'n', gameId: 'azul', part: '', playedOn: today(), players: [] };
    expect(shots.answers.LogPlay({ play: fresh })).toEqual({ logPlay: { id: 'n' } });
    const after = (shots.answers.Plays({}) as { plays: Play[] }).plays;
    expect(after[0]).toEqual({ ...fresh, createdAt: 20 });
    expect(after).toHaveLength(4);
    expect(shots.answers.LastPlays({})).toEqual({ lastPlays: [{ gameId: 'catan', playedOn: today(), count: 2 }] });
  });

  it('is ready once the collection shows Catan', async () => {
    const { page, log } = fakes();
    await scenario.ready!(page);
    expect(log).toEqual(['waitFor button More about Catan (first)']);
  });

  it('opens the log from the pop-up, clears its chip, then logs a play of Azul', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    expect(shots.clicked).toEqual([
      'button More about Catan (first)',
      'link /^Played/',
      'button /^Showing Catan/',
      'button Log a play',
      'button Azul',
      'button /^Players/',
      'dialog Players > button Done',
      'button /^Winner/',
      'checkbox Priya',
      'dialog Winner > button Done',
      'button Save',
    ]);
    expect(log).toEqual([
      'wait 1500',
      'waitFor heading Plays',
      'wait 1500',
      'fill searchbox Search games Azul',
      'fill dialog Players > textbox undefined (first) Jess',
      'fill dialog Players > textbox undefined (last) Priya',
      'waitFor text Today',
      'wait 3000',
    ]);
  });
});
