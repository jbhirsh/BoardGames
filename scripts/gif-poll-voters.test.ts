// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import pollVoters from './gif-scenarios/poll-voters.ts';

/** A page that logs what is found and done, and keeps the stub's route. */
function fakes() {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const locator = (name: string) => ({
    waitFor: () => Promise.resolve(void log.push(['waitFor', name])),
    dispatchEvent: (type: string, init: object) => Promise.resolve(void log.push([type, name, init])),
  });
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${role} ${String(options.name)}`),
  } as unknown as Page;
  const gif = { hold: (ms: number) => Promise.resolve(void log.push(['wait', ms])) } as Gif;
  return { page, gif, log, handle: () => handler };
}

describe('the poll-voters GIF scenario', () => {
  it('stubs a poll with two voters on its first game', async () => {
    const { page, handle } = fakes();
    await pollVoters.setup(page);
    const fulfill = vi.fn();
    const request = {
      method: () => 'POST',
      url: () => 'http://x/api/graphql',
      postDataJSON: () => ({ operationName: 'Poll', variables: {} }),
    };
    await handle()({ request: () => request, fulfill, fallback: vi.fn() });
    const answer = JSON.stringify(fulfill.mock.calls[0]);
    expect(answer).toContain('Sam');
    expect(answer).toContain('Dana');
  });

  it('waits for the poll, then rests a finger on the tick and lifts it, as touch', async () => {
    const { page, gif, log } = fakes();
    await pollVoters.ready(page);
    await pollVoters.play(page, gif);
    const finger = { pointerType: 'touch', bubbles: true };
    const tick = 'button /^Vote for .*\\(2 votes\\)/';
    expect(log).toEqual([
      ['waitFor', 'heading Game night'],
      ['wait', 1200],
      ['pointerdown', tick, finger],
      ['wait', 2400],
      ['pointerup', tick, finger],
      ['pointerout', tick, finger],
      ['wait', 1200],
    ]);
  });
});
