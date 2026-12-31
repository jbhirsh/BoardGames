// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import { GAMES_ADJUSTED } from '../e2e/cards.ts';
import adjusted from './gif-scenarios/rules-adjusted.ts';
import { answerGames } from './gif-setup.ts';

vi.mock('./gif-setup.ts', () => ({ answerGames: vi.fn(async () => {}) }));

// scripts/gif-scenarios/rules-adjusted.ts, against fakes that log what it does.

type Named = { name: string };

function fakes(toggleShown: boolean) {
  const log: unknown[][] = [];
  /** A locator that logs what is done to it, named by how it was found. */
  const locator = (name: string): Record<string, unknown> => ({
    name,
    waitFor: (options?: { state: string }) => {
      log.push(['waitFor', name, ...(options ? [options.state] : [])]);
      return Promise.resolve();
    },
    or: (other: Named) => locator(`${name} or ${other.name}`),
    isVisible: () => Promise.resolve(toggleShown),
    click: () => {
      log.push(['tap', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options: Named) => locator(`${name} > ${role} ${options.name}`),
  });
  const page = {
    getByRole: (role: string, options: Named) => locator(`${role} ${options.name}`),
  };
  const gif = (side: string) =>
    ({
      side,
      hold: () => Promise.resolve(),
      click: (_page: Page, target: Target): Promise<Point> => {
        log.push(['click', (target as unknown as Named).name]);
        return Promise.resolve({ x: 0, y: 0 });
      },
    }) as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the rules-adjusted scenario', () => {
  it('records the phone, dark, on Catan with what differs from our box in the answer', async () => {
    expect(adjusted.name).toBe('rules-adjusted');
    expect(adjusted.path).toBe('/rules/catan?p=4');
    expect(adjusted.viewport).toEqual({ width: 402, height: 874 });
    expect(adjusted.colorScheme).toBe('dark');
    const { page } = fakes(false);
    await adjusted.setup(page);
    expect(answerGames).toHaveBeenCalledWith(page, GAMES_ADJUSTED);
  });

  it.each([true, false])('opens the Rule Helper only if it is closed (closed: %s)', async (closed) => {
    const { page, log } = fakes(closed);
    await adjusted.ready(page);
    expect(log.filter(([kind]) => kind === 'tap')).toEqual(
      closed
        ? [
            ['tap', 'button Rule Helper'],
            ['tap', 'button Open the Rule Helper'],
          ]
        : [],
    );
  });

  it('opens the list from the row and closes it', async () => {
    const { page, gif, log } = fakes(false);
    await adjusted.play(page, gif('after'));
    expect(log.filter(([kind]) => kind === 'click')).toEqual([
      ['click', 'button Adjusted for our box'],
      ['click', 'dialog Our older box > button Close'],
    ]);
  });

  it("only holds main's page, which has no list", async () => {
    const { page, gif, log } = fakes(false);
    await adjusted.play(page, gif('before'));
    expect(log).toEqual([]);
  });
});
