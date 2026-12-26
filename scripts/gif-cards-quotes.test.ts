// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import quotes from './gif-scenarios/cards-quotes.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    getByText: (text: unknown) => locator(log, `${name} > text ${String(text)}`),
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, `${name} > ${role}${options ? ` ${String(options.name)}` : ''}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`),
    viewportSize: () => ({ width: 402, height: 874 }),
    waitForFunction: () => Promise.resolve(),
    waitForTimeout: () => Promise.resolve(),
  };
  const gif = {
    clickInShot: (_page: unknown, target: unknown) => {
      log.push(['tap', (target as { name: string }).name]);
      return Promise.resolve();
    },
    glide: vi.fn((): Promise<Point> => Promise.resolve({ x: 0, y: 0 })),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handler };
}

async function answerOf(handle: () => (route: unknown) => unknown, name: string) {
  const fulfill = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables: {} }),
  };
  await handle()({ request: () => request, fulfill, fallback: vi.fn() });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null;
}

describe('the cards-quotes scenario', () => {
  it('records the phone, dark, on the shelf game', () => {
    expect(quotes.path).toBe('/?v=grid&q=lost%20cities');
    expect(quotes.viewport).toEqual({ width: 402, height: 874 });
    expect(quotes.colorScheme).toBe('dark');
  });

  it('answers as the owner with one draft of the Scoring Rules, a rule citing four quotes', async () => {
    const { page, handle } = fakes();
    await quotes.setup(page);
    expect(await answerOf(handle, 'Session')).toEqual({ session: { admin: true } });
    const stored = (await answerOf(handle, 'GameCards')) as {
      gameCards: Array<{ kind: string; status: string; body: string }>;
    };
    expect(stored.gameCards.map((c) => [c.kind, c.status])).toEqual([['scoring', 'draft']]);
    const rules = (JSON.parse(stored.gameCards[0]!.body) as { rules: Array<{ sources: unknown[] }> }).rules;
    expect(rules[0]!.sources).toHaveLength(4);
  });

  it('is ready once the game has its pencil', async () => {
    const { page, log } = fakes();
    await quotes.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('taps one control at a time: Review, Scoring Rules, then the fold', async () => {
    const { page, gif, log } = fakes();
    await quotes.play(page, gif);
    const cards = 'dialog Review cards for Lost Cities';
    expect(log.filter(([what]) => ['click', 'tap'].includes(String(what))).map(([, name]) => name)).toEqual([
      'button Edit Lost Cities',
      'dialog Edit Lost Cities > button Review',
      `${cards} > button ${String(/^Scoring Rules/)}`,
      `${cards} > text 2 more quotes`,
    ]);
    expect(log).toContainEqual(['waitFor', `${cards} > text Points are counted at the start of your turn.`, undefined]);
  });
});
