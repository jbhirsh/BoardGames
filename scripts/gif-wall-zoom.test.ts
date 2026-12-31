// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif } from './gif-types.ts';
import wallZoom from './gif-scenarios/wall-zoom.ts';

/** A page that names each element by its role and name, and keeps what the setup saves. */
function fakePage() {
  const named = (role: string, options?: { name?: string | RegExp }) => ({
    label: `${role} ${String(options?.name)}`,
    getByRole: named,
    waitFor: () => Promise.resolve(),
  });
  const addInitScript = vi.fn(() => Promise.resolve());
  return { page: { getByRole: named, addInitScript } as unknown as Page, addInitScript };
}

async function taps(side: Gif['side']) {
  const tapped: string[] = [];
  const gif = {
    side,
    clickInShot: (_page: Page, target: unknown) =>
      Promise.resolve(void tapped.push((target as { label: string }).label)),
    hold: () => Promise.resolve(),
  } as unknown as Gif;
  await wallZoom.play(fakePage().page, gif);
  return tapped;
}

describe('the wall-zoom scenario', () => {
  it('records the phone, dark, on Azul’s score page with a game saved', async () => {
    expect(wallZoom).toMatchObject({
      path: '/score/azul',
      viewport: { width: 402, height: 874 },
      colorScheme: 'dark',
    });
    const { page, addInitScript } = fakePage();
    await wallZoom.setup(page);
    await wallZoom.ready(page);
    expect(addInitScript).toHaveBeenCalledOnce();
  });

  const close = 'button /^Close/';

  it('taps the small wall before, which opens the rules', async () => {
    expect(await taps('before')).toEqual(['img /after round 4/', close, 'img /after round 2/', close]);
  });

  it('opens two rounds’ walls large after', async () => {
    expect(await taps('after')).toEqual(['button /after round 4/', close, 'button /after round 2/', close]);
  });
});
