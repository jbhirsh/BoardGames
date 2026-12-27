// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import type { Gif, Scenario } from './gif-types.ts';
import popupPager from './gif-scenarios/motion-popup-pager.ts';
import popupDotsPhone from './gif-scenarios/motion-popup-dots-phone.ts';
import popupWheelClose from './gif-scenarios/motion-popup-wheel-close.ts';
import firstPlayerWheel from './gif-scenarios/motion-first-player-wheel.ts';

// Motion scenarios on a fake page: from home to the feature, then the motion.

/** A locator saying how it was found; a group of dots has `dots` of them. */
function locator(log: string[], name: string, dots: number): Locator {
  const self: Record<string, unknown> = {
    waitFor: () => Promise.resolve(),
    isVisible: () => Promise.resolve(true),
    count: () => Promise.resolve(dots),
    boundingBox: () => Promise.resolve({ x: 10, y: 20, width: 100, height: 400 }),
    scrollIntoViewIfNeeded: () => Promise.resolve(),
    first: () => self,
    nth: (i: number) => ({ ...self, toString: () => `${name}#${i}` }),
    toString: () => name,
  };
  const child = (how: string) => locator(log, `${name} > ${how}`, dots);
  self.getByRole = (role: string, options?: { name: string | RegExp }) => child(`${role} ${options?.name ?? ''}`);
  return self as unknown as Locator;
}

function fakes(dots = 2) {
  const log: string[] = [];
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, `${role} ${options?.name ?? ''}`, dots),
    getByPlaceholder: (text: string) => locator(log, `placeholder ${text}`, dots),
    locator: (css: string) => locator(log, css, dots),
    url: () => 'http://x/',
    keyboard: { type: (text: string) => Promise.resolve(void log.push(`type ${text}`)) },
    mouse: {
      move: (x: number, y: number) => Promise.resolve(void log.push(`move ${x} ${y}`)),
      wheel: (_x: number, y: number) => Promise.resolve(void log.push(`wheel ${y}`)),
    },
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: unknown) => {
      log.push(`click ${String(target)}`);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

async function play(scenario: Scenario, dots?: number) {
  const { page, gif, log } = fakes(dots);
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

  it('turns the pop-up’s pages forward by their dots, then back to the first', async () => {
    const clicks = (await play(popupPager, 3)).filter((l) => l.startsWith('click'));
    const dot = 'click dialog  > group Versions > button ';
    expect(clicks.slice(-3)).toEqual([`${dot}#1`, `${dot}#2`, dot]);
  });

  it('turns the pop-up forward once when it has no third page', async () => {
    const clicks = (await play(popupPager, 2)).filter((l) => l.startsWith('click'));
    expect(clicks.filter((l) => l.includes('Versions'))).toHaveLength(2);
  });

  it('taps the second dot of the pop-up’s footer, then the first', async () => {
    const clicks = (await play(popupDotsPhone)).filter((l) => l.startsWith('click'));
    const dot = 'click dialog  > group Versions > button ';
    expect(clicks.slice(-2)).toEqual([`${dot}#1`, `${dot}#0`]);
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
