// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/helper-timer.ts';

/** A locator that is only its name, which says how it was found. */
function locator(name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => Promise.resolve(),
    getByRole: (role: string, options: { name: string }) => locator(`${name} > ${role} ${options.name}`),
  };
}

function record(side: 'before' | 'after') {
  const clicks: string[] = [];
  const page = { getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`) };
  const gif = {
    side,
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      clicks.push((target as unknown as { name: string }).name.replace('region Rule Helper > ', ''));
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, clicks };
}

describe('the helper-timer scenario', () => {
  it('records the phone, dark, on the rules page', () => {
    expect(scenario.path).toBe('/rules/fixture-quest?p=2');
    expect(scenario.viewport).toEqual({ width: 402, height: 874 });
    expect(scenario.colorScheme).toBe('dark');
  });

  it('answers the games query with a setup step that names a timer', async () => {
    let handler!: (route: unknown) => unknown;
    const page = {
      route: (_match: unknown, h: typeof handler) => {
        handler = h;
        return Promise.resolve();
      },
    };
    await scenario.setup(page as unknown as Page);
    const fulfill = vi.fn();
    const request = { postDataJSON: () => ({ operationName: 'Games' }), url: () => 'http://x/api/graphql' };
    await handler({ request: () => ({ ...request, method: () => 'POST' }), fulfill, fallback: vi.fn() });
    expect((fulfill.mock.calls[0][0] as { body: string }).body).toContain('60-second timer');
  });

  it('is ready once the Rule Helper shows', async () => {
    const { page } = record('after');
    await expect(scenario.ready(page)).resolves.toBeUndefined();
  });

  it('picks a player, grows the rule’s timer into its tab, then opens the calculator', async () => {
    const { page, gif, clicks } = record('after');
    await scenario.play(page, gif);
    expect(clicks).toEqual([
      'button Setup',
      'button Pick a player',
      'button Spin',
      'button Pick a player',
      'button 60-second timer',
      'button Start',
      'button Open the Timer tab',
      'button Game end',
      'button Calculator',
    ]);
  });

  it('only holds on main, which has no timer in a rule', async () => {
    const { page, gif, clicks } = record('before');
    await scenario.play(page, gif);
    expect(clicks).toEqual([]);
  });
});
