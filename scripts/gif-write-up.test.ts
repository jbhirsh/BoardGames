// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import writeUp from './gif-scenarios/write-up.ts';

// The write-up scenario (#391) against a fake page: what its routes answer,
// and the moves it makes, in order.

const WINDOW = { width: 402, height: 874 };
const IN_VIEW = { x: 20, y: 400, width: 100, height: 40 };

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    boundingBox: () => Promise.resolve(IN_VIEW),
    evaluate: () => Promise.resolve(false),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    getByLabel: (label: string) => locator(log, `${name} > label ${label}`),
    getByText: (text: string) => locator(log, `${name} > text ${text}`),
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`),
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
    viewportSize: () => WINDOW,
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`),
    getByText: (text: string) => locator(log, `text ${text}`),
    waitForFunction: vi.fn(() => Promise.resolve()),
    waitForTimeout: (ms: number) => {
      log.push(['wait', ms]);
      return Promise.resolve();
    },
    keyboard: {
      press: (key: string) => {
        log.push(['press', key]);
        return Promise.resolve();
      },
      type: (text: string, options: unknown) => {
        log.push(['type', text, options]);
        return Promise.resolve();
      },
    },
  };
  const gif = {
    glide: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['glide', 'name' in target ? (target as unknown as { name: string }).name : target]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    drag: vi.fn(),
    scroll: vi.fn(),
    side: 'after',
    origin: 'http://127.0.0.1:4192',
  } as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handler };
}

/** What the scenario's route does with one GraphQL operation. */
async function answerOf(handle: () => (route: unknown) => unknown, name: string, variables: object = {}) {
  const fulfill = vi.fn();
  const fallback = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables }),
  };
  await handle()({ request: () => request, fulfill, fallback });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return { data: sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null, fallback };
}

type Collection = { games: { collection: Array<{ id: string; detail: unknown[] }> } };
const lostCities = (data: unknown) => (data as Collection).games.collection.find((g) => g.id === 'lost-cities');

describe('the write-up scenario', () => {
  it('opens on the grid, narrowed to the game, once its pencil is there', async () => {
    const { page, log } = fakes();
    expect(writeUp.path).toBe('/?v=grid&q=lost%20cities');
    await writeUp.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('answers as the owner, with no draft, then the draft, and the write-up once published', async () => {
    const { page, handle } = fakes();
    await writeUp.setup(page);
    expect((await answerOf(handle, 'Session')).data).toEqual({ session: { admin: true } });
    expect((await answerOf(handle, 'PendingSuggestions')).data).toEqual({ pendingSuggestions: [] });
    expect((await answerOf(handle, 'WriteUpDraft')).data).toEqual({ writeUpDraft: null });
    expect(lostCities((await answerOf(handle, 'Games')).data)?.detail).toEqual([]);
    const draft = (await answerOf(handle, 'DraftWriteUp')).data as { draftWriteUp: { sections: unknown[] } };
    expect(draft.draftWriteUp.sections).toHaveLength(2);
    const ideas = (await answerOf(handle, 'ToolIdeas')).data as { toolIdeas: Array<{ id: number }> };
    expect(ideas.toolIdeas.map((i) => i.id)).toEqual([1, 2]);
    expect((await answerOf(handle, 'DismissToolIdea', { id: 'lost-cities', ideaId: 1 })).data).toEqual({
      dismissToolIdea: true,
    });
    expect(
      ((await answerOf(handle, 'ToolIdeas')).data as { toolIdeas: Array<{ id: number }> }).toolIdeas.map((i) => i.id),
    ).toEqual([2]);
    const sections = [{ heading: 'Five Expeditions', body: 'Text.' }];
    expect((await answerOf(handle, 'PublishWriteUp', { sections })).data).toEqual({ publishWriteUp: sections });
    expect(lostCities((await answerOf(handle, 'Games')).data)?.detail).toEqual(sections);
    expect((await answerOf(handle, 'WishlistVotes')).fallback).toHaveBeenCalledOnce();
  });

  it('opens the sheet, drafts, renames a section, publishes, then dismisses a tool idea', async () => {
    const { page, gif, log } = fakes();
    await writeUp.play(page, gif);
    const sheet = 'dialog Write-up: Lost Cities';
    const edit = 'dialog Edit Lost Cities';
    const dismiss = 'dialog Ideas for tools > button Dismiss: Expedition tracker';
    expect(log.filter(([what]) => what !== 'wait')).toEqual([
      ['waitFor', 'button Edit Lost Cities', undefined],
      ['glide', 'button Edit Lost Cities'],
      ['click', 'button Edit Lost Cities'],
      ['waitFor', edit, undefined],
      ['click', `${edit} > button Generate`],
      ['waitFor', sheet, undefined],
      ['click', `${sheet} > button Edit`],
      ['click', `${sheet} > group Section 1 > label Heading`],
      ['press', 'ControlOrMeta+A'],
      ['type', 'Five Expeditions', { delay: 150 }],
      ['click', `${sheet} > button Publish`],
      ['waitFor', sheet, { state: 'hidden' }],
      ['waitFor', `${edit} > text Written`, undefined],
      ['waitFor', `${edit} > button Open the tool ideas for Lost Cities`, undefined],
      ['glide', `${edit} > button Open the tool ideas for Lost Cities`],
      ['click', `${edit} > button Open the tool ideas for Lost Cities`],
      ['waitFor', dismiss, undefined],
      ['waitFor', dismiss, undefined],
      ['glide', dismiss],
      ['click', dismiss],
      ['waitFor', dismiss, { state: 'hidden' }],
    ]);
  });
});
