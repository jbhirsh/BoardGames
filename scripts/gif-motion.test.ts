// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import type { Gif, Scenario } from './gif-types.ts';
import popupPager from './gif-scenarios/motion-popup-pager.ts';
import popupDotsPhone from './gif-scenarios/motion-popup-dots-phone.ts';
import popupWheelClose from './gif-scenarios/motion-popup-wheel-close.ts';
import firstPlayerWheel from './gif-scenarios/motion-first-player-wheel.ts';

// The motion scenarios (scripts/gif-scenarios/motion-*.ts) against a fake page: each gets to its feature from the
// home page, then does the moves that show the motion.

/** A locator that says how it was found; `later` is how many of its next buttons are still on the page. */
function locator(log: string[], name: string, nextsLeft: { count: number }): Locator {
  const self: Record<string, unknown> = {
    waitFor: () => Promise.resolve(),
    isVisible: () => Promise.resolve(!name.includes('Next') || nextsLeft.count-- > 0),
    boundingBox: () => Promise.resolve({ x: 10, y: 20, width: 100, height: 400 }),
    scrollIntoViewIfNeeded: () => Promise.resolve(),
    first: () => self,
    nth: () => self,
    toString: () => name,
  };
  const child = (how: string) => locator(log, `${name} > ${how}`, nextsLeft);
  self.getByRole = (role: string, options?: { name: string | RegExp }) => child(`${role} ${options?.name ?? ''}`);
  return self as unknown as Locator;
}

function fakes(nexts = 1) {
  const log: string[] = [];
  const nextsLeft = { count: nexts };
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, `${role} ${options?.name ?? ''}`, nextsLeft),
    getByPlaceholder: (text: string) => locator(log, `placeholder ${text}`, nextsLeft),
    locator: (css: string) => locator(log, css, nextsLeft),
    url: () => 'http://x/',
    waitForTimeout: () => Promise.resolve(),
    keyboard: { type: (text: string) => Promise.resolve(void log.push(`type ${text}`)) },
    mouse: {
      move: (x: number, y: number) => Promise.resolve(void log.push(`move ${x} ${y}`)),
      wheel: (_x: number, y: number) => Promise.resolve(void log.push(`wheel ${y}`)),
    },
  };
  const gif = {
    click: vi.fn((_page: Page, target: unknown) => {
      log.push(`click ${String(target)}`);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

async function play(scenario: Scenario, nexts?: number) {
  const { page, gif, log } = fakes(nexts);
  await scenario.ready!(page, gif);
  await scenario.play(page, gif);
  return log;
}

describe('the motion scenarios', () => {
  it('are named for their feature and screen', () => {
    expect([popupPager, popupDotsPhone, popupWheelClose, firstPlayerWheel].map((s) => s.name)).toEqual([
      'flow-popup-pager-desktop',
      'flow-popup-dots-phone',
      'flow-popup-wheel-close-desktop',
      'flow-first-player-wheel-phone',
    ]);
  });

  it('turns the pop-up’s pages forward, then back', async () => {
    const clicks = (await play(popupPager, 2)).filter((l) => l.startsWith('click'));
    expect(clicks.slice(-3)).toEqual([
      'click dialog  > button /^Next: /',
      'click dialog  > button /^Next: /',
      'click dialog  > button /^Previous: /',
    ]);
  });

  it('turns the pop-up forward once when it has no second page', async () => {
    const clicks = (await play(popupPager, 1)).filter((l) => l.startsWith('click'));
    expect(clicks.slice(-2)).toEqual(['click dialog  > button /^Next: /', 'click dialog  > button /^Previous: /']);
  });

  it('taps the second dot of the pop-up’s footer, then the first', async () => {
    const clicks = (await play(popupDotsPhone)).filter((l) => l.startsWith('click'));
    const dot = 'click dialog  > group Versions > button ';
    expect(clicks.slice(-2)).toEqual([dot, dot]);
  });

  it('pulls the pop-up closed with a run of wheel turns', async () => {
    const log = await play(popupWheelClose);
    expect(log).toContain('move 60 140');
    expect(log.filter((l) => l.startsWith('wheel'))).toHaveLength(14);
  });

  it('spins the first-player wheel', async () => {
    const log = await play(firstPlayerWheel);
    expect(log.at(-1)).toBe('click button Spin');
  });
});
