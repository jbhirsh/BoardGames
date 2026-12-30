// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/chat-reading.ts';

// The chat-reading scenario on a fake page: the answer it stubs, then each tap in order.

type Route = (route: unknown) => unknown;

function fakes() {
  const log: string[] = [];
  let handle!: Route;
  let matches!: (url: URL) => boolean;
  const locator = (name: string): Record<string, unknown> => ({
    name,
    getByRole: (role: string, options: { name: string }) => locator(`${name} > ${role} ${options.name}`),
    waitFor: () => Promise.resolve(),
  });
  const page = {
    route: (match: typeof matches, handler: Route) => {
      matches = match;
      handle = handler;
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`),
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: (_page: Page, target: Target): Promise<Point> => {
      log.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    },
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handle, matches: () => matches };
}

describe('the chat-reading scenario', () => {
  it('streams an answer to the question, and leaves every other request alone', async () => {
    const { page, handle, matches } = fakes();
    await scenario.setup(page);
    expect(matches()(new URL('http://x/api/graphql'))).toBe(true);
    expect(matches()(new URL('http://x/rules/7-wonders'))).toBe(false);
    const route = (body: string | null) => ({
      request: () => ({ postData: () => body }),
      fulfill: vi.fn<(answer: { body: string }) => void>(),
      fallback: vi.fn<() => void>(),
    });
    const asked = route('{"query":"subscription { askRules }"}');
    await handle()(asked);
    expect(asked.fulfill.mock.calls[0]![0].body).toContain('"askRules"');
    for (const other of [route('{"query":"{ games }"}'), route(null)]) {
      await handle()(other);
      expect(other.fallback).toHaveBeenCalled();
    }
  });

  it('opens the chat once the page is ready, then asks a starter question', async () => {
    const { page, gif, log } = fakes();
    await scenario.ready(page);
    await scenario.play(page, gif);
    expect(log).toEqual(['button Ask AI', 'group Try asking > button How does a turn go?']);
  });
});
