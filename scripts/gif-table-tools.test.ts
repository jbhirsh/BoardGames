// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import firstPlayer from './gif-scenarios/first-player.ts';
import tableTimer from './gif-scenarios/table-timer.ts';
import timer from './gif-scenarios/timer.ts';
import cards from './gif-scenarios/first-player-cards.ts';
import fingers from './gif-scenarios/first-player-fingers.ts';
import potato from './gif-scenarios/first-player-potato.ts';

// Table timer and first-player scenarios (#422) on a fake page: openings,
// waits, taps.

const clicked = vi.hoisted(() => [] as string[]);
/** A locator that logs what is waited for, named by how it was found. */
function locator(log: string[], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: (options?: { state?: string; timeout?: number }) => {
      log.push(`waitFor ${name}${options?.state ? ` ${options.state}` : ''}`);
      return Promise.resolve();
    },
    isEnabled: () => Promise.resolve(true),
    dispatchEvent: (type: string, init: { pointerId: number }) => {
      log.push(`${type} ${init.pointerId} on ${name}`);
      return Promise.resolve();
    },
    filter: (options: { hasText: string }) => locator(log, `${name} with ${options.hasText}`),
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, `${name} > ${role} ${options?.name}`),
  };
}

function fakes() {
  const log: string[] = [];
  clicked.length = 0;
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) => locator(log, `${role} ${options?.name}`),
    waitForTimeout: () => Promise.resolve(),
    getByText: (text: string) => locator(log, `text ${text}`),
    addInitScript: (fn: () => void) => {
      log.push('init script');
      const stored: Record<string, string> = {};
      vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => (stored[k] = v) });
      fn();
      log.push(`stored ${JSON.stringify(stored)}`);
      vi.unstubAllGlobals();
      return Promise.resolve();
    },
  };
  return {
    page: page as unknown as Page,
    gif: {
      clickInShot: (_page: unknown, target: { name: string }) => {
        clicked.push(target.name);
        return Promise.resolve();
      },
    } as unknown as Gif,
    log,
  };
}

describe('the table timer scenario', () => {
  it('opens Poetry for Neanderthals’ timer at 5 seconds and waits for Start', async () => {
    const { page, log } = fakes();
    expect(tableTimer.path).toBe('/timer/poetry-for-neanderthals');
    await tableTimer.setup!(page);
    expect(log).toContain('stored {"timer:poetry-for-neanderthals":"{\\"status\\":\\"idle\\",\\"length\\":5}"}');
    await tableTimer.ready!(page);
    expect(log).toContain('waitFor button Start');
  });

  it('starts, waits for Time’s up, taps Next team and waits for the next team’s turn', async () => {
    const { page, gif, log } = fakes();
    await tableTimer.play(page, gif);
    expect(clicked).toEqual(['button Start', "alertdialog Time's up > button Next team"]);
    expect(log).toEqual(["waitFor alertdialog Time's up", "waitFor button /Team Mad's turn/"]);
  });
});

describe('the first-player scenario', () => {
  it("opens Poetry for Neanderthals' own page and waits for Spin", async () => {
    const { page, log } = fakes();
    expect(firstPlayer.path).toBe('/first/poetry-for-neanderthals');
    await firstPlayer.ready!(page);
    expect(log).toEqual(['waitFor button Spin']);
  });

  it('spins, taps Start the timer and starts it', async () => {
    const { page, gif, log } = fakes();
    await firstPlayer.play(page, gif);
    expect(clicked).toEqual(['button Spin', 'link Start the timer', 'button Start']);
    expect(log).toEqual(['waitFor status undefined with goes first', 'waitFor button Start']);
  });
});

describe('the picker and timer GIF scenarios', () => {
  it('runs the timer: Start, Pause, then Next team from the turn order', async () => {
    const { page, gif, log } = fakes();
    await timer.ready!(page);
    await timer.play(page, gif);
    expect(clicked).toEqual([
      'button Start',
      'button Pause',
      'button /turn\\. Show the turn order/',
      'dialog Turn order > button Next team',
    ]);
    expect(log).toContain('waitFor dialog Turn order hidden');
  });

  it('flips the cards after picking the way', async () => {
    const { page, gif, log } = fakes();
    await cards.ready!(page);
    await cards.play(page, gif);
    expect(clicked.slice(0, 2)).toEqual(['button /Way to pick/', 'button Cards']);
    expect(clicked).toHaveLength(6);
    expect(log).toContain('waitFor button Spin');
  });

  it('puts four fingers down and waits for who goes first', async () => {
    const { page, gif, log } = fakes();
    await fingers.ready!(page);
    await fingers.play(page, gif);
    expect(clicked).toEqual(['button /Way to pick/', 'button Fingers']);
    expect(log.filter((entry) => entry.startsWith('pointerdown'))).toHaveLength(4);
    expect(log).toContain('waitFor status undefined with goes first');
  });

  it('starts hot potato and waits for the boom', async () => {
    const { page, gif, log } = fakes();
    await potato.ready!(page);
    await potato.play(page, gif);
    expect(clicked).toEqual(['button /Way to pick/', 'button Hot potato', 'button Start']);
    expect(log).toContain('waitFor text Boom!');
  });
});
