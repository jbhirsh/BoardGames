// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Scenario } from './gif-types.ts';
import browse from './gif-scenarios/redesign-browse.ts';
import browseDesktop from './gif-scenarios/redesign-browse-desktop.ts';
import hogwarts from './gif-scenarios/redesign-hogwarts-setup.ts';
import wishlist from './gif-scenarios/redesign-wishlist.ts';

// The redesign's four GIF scenarios (#481) on a fake page: openings, waits, taps.

/** A locator named by how it was found; what is done to it is logged. */
function locator(log: string[], name: string, hasMatch: boolean): Record<string, unknown> {
  const child = (how: string) => locator(log, `${name} > ${how}`, hasMatch);
  return {
    waitFor: () => {
      log.push(`waitFor ${name}`);
      return Promise.resolve();
    },
    count: () => Promise.resolve(hasMatch ? 1 : 0),
    isVisible: () => Promise.resolve(true),
    or: () => child('or'),
    boundingBox: () => Promise.resolve({ x: 10, y: 20, width: 100, height: 60 }),
    getByRole: (role: string, options?: { name: string | RegExp }) => child(options ? `${role} ${options.name}` : role),
    locator: (css: string) => child(css),
    first: () => child('first'),
    nth: (n: number) => child(`#${n}`),
  };
}

function fakes(hasMatch = true) {
  const log: string[] = [];
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, options ? `${role} ${options.name}` : role, hasMatch),
    locator: (css: string) => locator(log, css, hasMatch),
    keyboard: { press: (key: string) => Promise.resolve(void log.push(`press ${key}`)) },
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: unknown): Promise<Point> => {
      log.push(`click ${(target as { label: string }).label}`);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    swipe: vi.fn(() => {
      log.push('swipe');
      return Promise.resolve();
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

/** Runs a scenario with every locator carrying a label, so a click shows what it hit. */
async function play(scenario: Scenario, hasMatch = true) {
  const { page, gif, log } = fakes(hasMatch);
  const labelled = (obj: Record<string, unknown>, label: string): Record<string, unknown> =>
    new Proxy(obj, {
      get(target, key: string) {
        if (key === 'label') return label;
        const value = target[key];
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          const result = (value as (...a: unknown[]) => unknown)(...args);
          const text = args
            .map((a) =>
              a instanceof RegExp
                ? a.source
                : typeof a === 'string'
                  ? a
                  : typeof a === 'object'
                    ? (a as { name?: string }).name
                    : JSON.stringify(a),
            )
            .join(' ');
          return result && typeof result === 'object' && 'getByRole' in result
            ? labelled(result, `${label} > ${key} ${text}`.trim())
            : result;
        };
      },
    });
  const wrapped = labelled(page as unknown as Record<string, unknown>, 'page');
  await scenario.play(wrapped as unknown as Page, gif);
  return log;
}

describe('the redesign scenarios', () => {
  it('open the collection on a phone, the wishlist, and the desktop, and Hogwarts at four players', () => {
    expect([browse.path, browse.viewport?.width]).toEqual(['/', 402]);
    expect([wishlist.path, wishlist.viewport?.width]).toEqual(['/?c=want', 402]);
    expect([browseDesktop.path, browseDesktop.viewport?.width]).toEqual(['/', 1470]);
    expect(hogwarts.path).toBe('/rules/hogwarts-battle?p=4');
  });

  it('wait for the control they start from', async () => {
    for (const scenario of [browse, wishlist, browseDesktop, hogwarts]) {
      const { page, log } = fakes();
      await scenario.ready(page);
      expect(log).toHaveLength(1);
    }
  });

  it('browse cards, swipe a picture, open and close a pop-up, then go back to rows', async () => {
    const log = await play(browse);
    expect(log.filter((line) => line.startsWith('click') || line === 'swipe').length).toBe(5);
    expect(log.some((line) => line.includes('Show as rows'))).toBe(true);
  });

  it('browse the wishlist cards and open a pop-up', async () => {
    const log = await play(wishlist);
    expect(log.filter((line) => line.startsWith('click')).length).toBe(2);
    expect(log).toContain('press Escape');
  });

  it('browse the grid on a desktop, open a pop-up, and switch to the list', async () => {
    const log = await play(browseDesktop);
    expect(log.some((line) => line.includes('List view'))).toBe(true);
    expect(log).toContain('press Escape');
  });

  it('pick another Hogwarts game, and follow a Pick a player link where a step has one', async () => {
    expect((await play(hogwarts, true)).filter((line) => line.startsWith('click')).length).toBe(4);
    expect((await play(hogwarts, false)).filter((line) => line.startsWith('click')).length).toBe(3);
  });
});
