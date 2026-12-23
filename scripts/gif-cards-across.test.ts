// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point } from './gif-types.ts';
import across from './gif-scenarios/cards-across.ts';

const found = () => ({ waitFor: () => Promise.resolve(), getByText: () => ({ waitFor: () => Promise.resolve() }) });

describe('the cards-across scenario', () => {
  it('records the phone, dark, on the game whose quote a page break cuts', () => {
    expect(across.path).toBe('/rules/fixture-quest');
    expect(across.viewport).toEqual({ width: 402, height: 874 });
    expect(across.colorScheme).toBe('dark');
  });

  it('only holds the page on main, which has no such chip', async () => {
    const waitForTimeout = vi.fn(() => Promise.resolve());
    const click = vi.fn();
    await across.play({ waitForTimeout } as unknown as Page, { side: 'before', click } as unknown as Gif);
    expect(waitForTimeout).toHaveBeenCalledWith(2000);
    expect(click).not.toHaveBeenCalled();
  });

  it('taps the one chip for both pages', async () => {
    const page = {
      getByRole: (role: string, options: { name: string | RegExp }) => ({
        ...found(),
        name: `${role} ${String(options.name)}`,
      }),
      waitForTimeout: () => Promise.resolve(),
    };
    const click = vi.fn((): Promise<Point> => Promise.resolve({ x: 0, y: 0 }));
    await across.play(page as unknown as Page, { side: 'after', click } as unknown as Gif);
    expect(click).toHaveBeenCalledExactlyOnceWith(
      page,
      expect.objectContaining({ name: `link ${String(/pages 5 to 6/)}` }),
    );
  });

  it('answers the games query with the card, and opens its Setup tab', async () => {
    const route = vi.fn(() => Promise.resolve());
    await across.setup({ route } as unknown as Page);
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
    await across.ready({
      getByRole: (_role: string, options: { name: string }) => element(options.name),
    } as unknown as Page);
    // The closed Rule Helper is opened, then its Setup tab.
    expect(click).toHaveBeenCalledTimes(2);
  });
});
