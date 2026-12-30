// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import sortGlideDesktop from './gif-scenarios/sort-glide-desktop.ts';

/** A page and gif that log every call, in order, naming each element by its role and name. */
function fakes() {
  const log: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      log.push([name, ...args]);
      return Promise.resolve();
    };
  const named = (role: string, options?: { name?: string | RegExp }) => ({
    label: `${role} ${String(options?.name)}`,
    getByRole: named,
    waitFor: record('waitFor'),
  });
  const page = {
    getByRole: named,
    getByPlaceholder: (text: string) => ({ label: text }),
    keyboard: { type: record('type') },
  };
  const gif = {
    hold: record('wait'),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the computer sorting glide scenario', () => {
  it('records its own window on the home page', () => {
    expect(sortGlideDesktop.path).toBe('/');
    expect(sortGlideDesktop.viewport).toEqual({ width: 1470, height: 956 });
  });

  it('is ready once the control it starts from is there', async () => {
    const { page, log } = fakes();

    await sortGlideDesktop.ready(page);

    expect(log).toEqual([['waitFor']]);
  });

  it('sorts, then changes the view', async () => {
    const { page, gif, log } = fakes();

    await sortGlideDesktop.play(page, gif);

    const taps = log.filter(([kind]) => kind === 'click').map(([, label]) => label);
    expect(taps).toEqual([
      `button ${String(/^Sort/)}`,
      `radio ${String(/Quickest/)}`,
      `button ${String(/^Sort/)}`,
      `radio ${String(/^[^A]*A[^Z]*Z/)}`,
      'button Grid view',
    ]);
  });
});
