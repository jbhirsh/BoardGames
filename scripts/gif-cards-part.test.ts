// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import part from './gif-scenarios/cards-part.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options?: { name: string }) =>
      locator(log, `${name} > ${role}${options ? ` ${options.name}` : ''}`),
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
    getByRole: (role: string, options?: { name: string }) => locator(log, options ? `${role} ${options.name}` : role),
    viewportSize: () => ({ width: 402, height: 874 }),
    waitForFunction: () => Promise.resolve(),
    waitForTimeout: () => Promise.resolve(),
  };
  const gif = {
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

describe('the cards-part scenario', () => {
  it('records the phone, dark, on the deck’s card', () => {
    expect(part.path).toBe('/?v=grid&q=card%20deck');
    expect(part.viewport).toEqual({ width: 402, height: 874 });
    expect(part.colorScheme).toBe('dark');
  });

  it('answers as the owner: nothing drafted until Generate, then four drafts', async () => {
    const { page, handle } = fakes();
    await part.setup(page);
    expect(await answerOf(handle, 'Session')).toEqual({ session: { admin: true } });
    expect(await answerOf(handle, 'GameCards')).toEqual({ gameCards: [] });
    expect(await answerOf(handle, 'WriteUpDraft')).toEqual({ writeUpDraft: null });
    expect(await answerOf(handle, 'FillInRun')).toMatchObject({ fillInRun: { state: 'NONE' } });
    const generated = (await answerOf(handle, 'GenerateGameCards')) as {
      generateGameCards: { cards: Array<{ kind: string }> };
    };
    expect(generated.generateGameCards.cards.map((c) => c.kind)).toEqual(['setup', 'scoring', 'calculator', 'howto']);
    const stored = (await answerOf(handle, 'GameCards')) as { gameCards: unknown[] };
    expect(stored.gameCards).toHaveLength(4);
  });

  it('is ready once the card’s arrow to Euchre is there', async () => {
    const { page, log } = fakes();
    await part.ready(page);
    expect(log).toEqual([['waitFor', 'button Next: Euchre']]);
  });

  it('taps one control at a time: the arrow, the pencil, Generate', async () => {
    const { page, gif, log } = fakes();
    await part.play(page, gif);
    expect(log.filter(([what]) => what === 'click').map(([, name]) => name)).toEqual([
      'button Next: Euchre',
      'button Edit Euchre',
      'dialog > button Generate setup and score',
    ]);
    expect(log).toContainEqual(['waitFor', 'dialog Review cards for Euchre']);
  });
});
