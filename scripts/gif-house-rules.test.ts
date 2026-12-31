// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/house-rules.ts';

// The house-rules scenario on a fake page: the card it answers, then each tap in order.

function fakes() {
  const log: string[] = [];
  let handle!: (route: unknown) => unknown;
  const locator = (name: string): Record<string, unknown> => ({
    name,
    isVisible: () => Promise.resolve(true),
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${name} > ${role} ${options.name}`),
    waitFor: () => Promise.resolve(),
  });
  const page = {
    route: (_match: unknown, handler: typeof handle) => {
      handle = handler;
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${role} ${options.name}`),
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: (_page: Page, target: Target): Promise<Point> => {
      log.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    },
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handle };
}

describe('the house-rules scenario', () => {
  it('answers Hogwarts Battle a card whose Don’t forget has topics', async () => {
    const { page, handle } = fakes();
    await scenario.setup(page);
    const fulfill = vi.fn<(answer: { body: string }) => void>();
    const request = { method: () => 'POST', url: () => 'http://x/api/graphql' };
    await handle()({
      request: () => ({ ...request, postDataJSON: () => ({ operationName: 'ApprovedCards', variables: {} }) }),
      fulfill,
      fallback: vi.fn(),
    });
    expect(fulfill.mock.calls[0][0].body).toContain('Villains');
  });

  it('opens House rules, closes it, then opens a topic and another', async () => {
    const { page, gif, log } = fakes();
    await scenario.play(page, gif);
    expect(log).toEqual([
      'button Rule Helper',
      'group Rule Helper > button How to play',
      'button /^House rules/',
      'button /^House rules/',
      'button /^Cards/',
      'button /^Villains/',
    ]);
  });
});
