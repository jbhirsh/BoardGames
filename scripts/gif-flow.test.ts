// @vitest-environment node
import { readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import { SCREENS, flow, toGame } from './gif-flow.ts';
import type { Gif, Point, Scenario } from './gif-types.ts';

// The flows (scripts/gif-scenarios/flow-*.ts) against a fake page: each starts at the home page, makes its
// taps in order and ends by waiting for its feature.

/** A locator that says how it was found, and whether it is on the page. */
function locator(log: string[], name: string, shown: (name: string) => boolean): Locator {
  const self: Record<string, unknown> = {
    waitFor: () => (shown(name) ? Promise.resolve() : Promise.reject(new Error('timeout'))),
    isVisible: () => Promise.resolve(shown(name)),
    boundingBox: () => Promise.resolve({ x: 10, y: 20, width: 100, height: 40 }),
    scrollIntoViewIfNeeded: () => Promise.resolve(void log.push(`scroll ${name}`)),
    first: () => self,
    toString: () => name,
  };
  const child = (how: string) => locator(log, `${name} > ${how}`, shown);
  self.getByRole = (role: string, options?: { name: string | RegExp }) => child(`${role} ${options?.name ?? ''}`);
  self.locator = (css: string) => child(css);
  return self as unknown as Locator;
}

function fakes(shown: (name: string) => boolean = () => true) {
  const log: string[] = [];
  const page = {
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      locator(log, `${role} ${options?.name ?? ''}`, shown),
    getByPlaceholder: (text: string) => locator(log, `placeholder ${text}`, shown),
    locator: (css: string) => locator(log, css, shown),
    url: () => 'http://x/',
    waitForTimeout: () => Promise.resolve(),
    keyboard: { type: (text: string) => Promise.resolve(void log.push(`type ${text}`)) },
  };
  const gif = {
    drag: vi.fn((_page: Page, from: unknown, to: unknown): Promise<void> => {
      log.push(`drag ${JSON.stringify(from)} ${JSON.stringify(to)}`);
      return Promise.resolve();
    }),
    click: vi.fn((_page: Page, target: unknown): Promise<Point> => {
      log.push(`click ${String(target)}`);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('flow', () => {
  const steps = [...toGame('Catan'), { tap: [(p: Page) => p.getByRole('button', { name: 'Go' })] }];
  const end = [(p: Page) => p.getByRole('heading', { name: 'Here' })];

  it('opens the home page at the screen size, and taps its steps in order', async () => {
    const scenario = flow('thing', 'desktop', steps, end);
    expect(scenario).toMatchObject({ name: 'flow-thing-desktop', path: '/', viewport: SCREENS.desktop });
    expect(flow('thing', 'phone', steps, end).viewport).toEqual({ width: 402, height: 874 });
    const { page, gif, log } = fakes();
    await scenario.ready!(page, gif);
    await scenario.play(page, gif);
    expect(log.filter((l) => l.startsWith('click') || l.startsWith('type'))).toEqual([
      'click placeholder Search games...',
      'type Catan',
      'click link Play Catan',
      'click button Go',
    ]);
  });

  it('taps the first of a step’s controls that shows up, the new page’s before main’s', async () => {
    const both = [
      {
        tap: [(p: Page) => p.getByRole('button', { name: 'New' }), (p: Page) => p.getByRole('button', { name: 'Old' })],
      },
    ];
    const old = fakes((name) => !name.includes('New'));
    await flow('x', 'phone', both, end).play(old.page, old.gif);
    expect(old.log).toContain('click button Old');
    const fresh = fakes();
    await flow('x', 'phone', both, end).play(fresh.page, fresh.gif);
    expect(fresh.log).toContain('click button New');
  });

  it('fails, naming where it was, when a control never shows', async () => {
    const { page, gif } = fakes((name) => !name.includes('Go'));
    await expect(flow('x', 'phone', steps, end).play(page, gif)).rejects.toThrow(/none of button Go showed up at http/);
  });

  it('ends with its last move, once the feature shows', async () => {
    const { page, gif, log } = fakes();
    const finish = vi.fn(() => Promise.resolve(void log.push('finish')));
    await flow('x', 'phone', steps, end, finish).play(page, gif);
    expect(finish).toHaveBeenCalledWith(page, gif);
    expect(log.at(-1)).toBe('finish');
  });

  it('fails when the feature never shows', async () => {
    const { page, gif } = fakes((name) => !name.includes('Here'));
    await expect(flow('x', 'phone', steps, end).play(page, gif)).rejects.toThrow(/heading Here/);
  });
});

const DIR = new URL('./gif-scenarios/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.startsWith('flow-'));
const scenarios = await Promise.all(
  files.map(async (file) => ({
    file,
    scenario: ((await import(`./gif-scenarios/${file}`)) as { default: Scenario }).default,
  })),
);

describe('every flow scenario', () => {
  it('is a phone one and a desktop one for each feature', () => {
    const names = scenarios.map((s) => s.scenario.name);
    expect(names).toHaveLength(22);
    for (const name of names) {
      const other = name!.endsWith('-phone')
        ? name!.replace(/-phone$/, '-desktop')
        : name!.replace(/-desktop$/, '-phone');
      expect(names).toContain(other);
    }
  });

  for (const { file, scenario } of scenarios) {
    it(`${file} gets to its feature from the home page`, async () => {
      const { page, gif, log } = fakes();
      await scenario.ready!(page, gif);
      await scenario.play(page, gif);
      expect(scenario.path).toBe('/');
      expect(log.some((l) => l.startsWith('click'))).toBe(true);
    });
  }
});
