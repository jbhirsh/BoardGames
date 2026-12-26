// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import review from './gif-scenarios/cards-review.ts';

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
    filter: () => locator(log, `${name} (filtered)`),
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

async function answerOf(handle: () => (route: unknown) => unknown, name: string, variables: object = {}) {
  const fulfill = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables }),
  };
  await handle()({ request: () => request, fulfill, fallback: vi.fn() });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null;
}

describe('the cards-review scenario', () => {
  it('records the phone, dark, on the shelf game', () => {
    expect(review.path).toBe('/?v=grid&q=lost%20cities');
    expect(review.viewport).toEqual({ width: 402, height: 874 });
    expect(review.colorScheme).toBe('dark');
  });

  it('answers as the owner: nothing drafted until Generate, then drafts, then Approve stores them', async () => {
    const { page, handle } = fakes();
    await review.setup(page);
    expect(await answerOf(handle, 'Session')).toEqual({ session: { admin: true } });
    expect(await answerOf(handle, 'GameCards')).toEqual({ gameCards: [] });
    expect(await answerOf(handle, 'FillInRun')).toMatchObject({ fillInRun: { state: 'NONE' } });
    const generated = (await answerOf(handle, 'GenerateGameCards')) as {
      generateGameCards: { cards: Array<{ kind: string; status: string }> };
    };
    expect(generated.generateGameCards.cards.map((c) => [c.kind, c.status])).toEqual([
      ['setup', 'draft'],
      ['scoring', 'draft'],
      ['calculator', 'draft'],
      ['howto', 'draft'],
    ]);
    const saved = await answerOf(handle, 'SaveGameCard', { kind: 'scoring', body: '{"rules":[]}', approve: true });
    expect(saved).toMatchObject({ saveGameCard: { kind: 'scoring', status: 'approved' } });
    const stored = (await answerOf(handle, 'GameCards')) as { gameCards: Array<{ kind: string; status: string }> };
    expect(stored.gameCards.map((c) => c.status)).toEqual(['draft', 'approved', 'draft', 'draft']);
    const kept = await answerOf(handle, 'SaveGameCard', { kind: 'setup', body: '{}', approve: false });
    expect(kept).toMatchObject({ saveGameCard: { status: 'draft' } });
  });

  it('is ready once the game has its pencil', async () => {
    const { page, log } = fakes();
    await review.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('taps one control at a time: Generate, a part, its Approve, Approve all, Close', async () => {
    const { page, gif, log } = fakes();
    await review.play(page, gif);
    const sheet = 'dialog Edit Lost Cities';
    const cards = 'dialog Review cards for Lost Cities';
    expect(log.filter(([what]) => ['click', 'tap'].includes(String(what))).map(([, name]) => name)).toEqual([
      'button Edit Lost Cities',
      `${sheet} > button Generate setup and score`,
      `${cards} > button ${String(/^Scoring Rules/)}`,
      `${cards} > button Approve rules`,
      `${cards} > button Approve all`,
      `${cards} > button Close`,
    ]);
    expect(log).toContainEqual(['waitFor', `${cards} > text /Saved. Visitors now see/`, undefined]);
    expect(log.map(([, name]) => name)).toContain(`${sheet} > status (filtered)`);
  });
});
