// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point } from './gif-types.ts';
import onePage from './gif-scenarios/cards-one-page.ts';

const found = () => ({ waitFor: () => Promise.resolve(), getByText: () => ({ waitFor: () => Promise.resolve() }) });

describe('the cards-one-page scenario', () => {
  it('records the phone, dark, on the game whose step cites a page twice', () => {
    expect(onePage.path).toBe('/rules/fixture-quest');
    expect(onePage.viewport).toEqual({ width: 402, height: 874 });
    expect(onePage.colorScheme).toBe('dark');
  });

  it('taps the first page 5 chip, which main has too', async () => {
    const page = {
      getByRole: (role: string, options: { name: string | RegExp }) => ({
        ...found(),
        name: `${role} ${String(options.name)}`,
        first: () => ({ name: `first ${role} ${String(options.name)}` }),
      }),
    };
    const click = vi.fn((): Promise<Point> => Promise.resolve({ x: 0, y: 0 }));
    const hold = () => Promise.resolve();
    await onePage.play(page as unknown as Page, { side: 'before', click, hold } as unknown as Gif);
    expect(click).toHaveBeenCalledExactlyOnceWith(
      page,
      expect.objectContaining({ name: `first link ${String(/p\.5/)}` }),
    );
  });

  it('answers the games query with the card, and opens its Setup tab', async () => {
    const route = vi.fn(() => Promise.resolve());
    await onePage.setup({ route } as unknown as Page);
    expect(route).toHaveBeenCalledOnce();
    const click = vi.fn(() => Promise.resolve());
    const element = (name: string): Record<string, unknown> => ({
      name,
      or: () => element(name),
      waitFor: () => Promise.resolve(),
      isVisible: () => Promise.resolve(true),
      click: () => click(),
      getByRole: (_role: string, options: { name: string }) => element(options.name),
    });
    await onePage.ready({
      getByRole: (_role: string, options: { name: string }) => element(options.name),
    } as unknown as Page);
    // The closed Rule Helper is opened (by its button or a dock's handle), then its Setup tab.
    expect(click).toHaveBeenCalledTimes(3);
  });
});
