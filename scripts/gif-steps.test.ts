// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import { editButtonReady, openEditSheet, startButtonReady } from './gif-steps.ts';
import type { Gif } from './gif-types.ts';

/** A page that logs each wait, naming locators by how they were found. */
function fakes() {
  const log: unknown[][] = [];
  const locator = (name: string) => ({
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
  });
  const page = {
    getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`),
    viewportSize: () => ({ width: 402, height: 874 }),
    waitForFunction: () => Promise.resolve(),
    waitForTimeout: (ms: number) => {
      log.push(['pause', ms]);
      return Promise.resolve();
    },
  } as unknown as Page;
  const gif = {
    glide: vi.fn(() => Promise.resolve({ x: 0, y: 0 })),
    click: vi.fn((_page: Page, target: unknown) => {
      log.push(['click', (target as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page, gif, log };
}

describe('openEditSheet', () => {
  it.each([
    [undefined, 800],
    [1200, 1200],
  ])('pauses %s (%i ms), taps the pencil and waits for the sheet', async (pause, ms) => {
    const { page, gif, log } = fakes();
    const sheet = await openEditSheet(page, gif, 'Lost Cities', pause);
    expect((sheet as unknown as { name: string }).name).toBe('dialog Edit Lost Cities');
    expect(log).toEqual([
      ['pause', ms],
      ['waitFor', 'button Edit Lost Cities'],
      ['click', 'button Edit Lost Cities'],
      ['waitFor', 'dialog Edit Lost Cities'],
    ]);
  });
});

describe('editButtonReady', () => {
  it("waits for the game's pencil", async () => {
    const { page, log } = fakes();
    await editButtonReady('Lost Cities')(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities']]);
  });
});

describe('startButtonReady', () => {
  it('waits for Start', async () => {
    const { page, log } = fakes();
    await startButtonReady(page);
    expect(log).toEqual([['waitFor', 'button Start']]);
  });
});
