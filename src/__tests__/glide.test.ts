import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewTransitionInstance } from 'react';
import {
  atOnce,
  canGlide,
  coversReady,
  fadeWhereItWas,
  isAtOnce,
  onScreenGames,
  readyNearScreen,
  slideIn,
  whenTransitionEnds,
} from '../components/glide';
import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { stubMatchMedia } from './helpers/stubMatchMedia';

/** A game's line at `top`, 100px tall, with its cover. */
function line(box: HTMLElement, slug: string, top: number, height = 100): HTMLElement {
  const el = document.createElement('li');
  el.id = `game-${slug}`;
  el.append(document.createElement('img'));
  el.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, height }) as DOMRect;
  box.append(el);
  return el;
}

const newBox = () => document.body.appendChild(document.createElement('div'));

/** The pictures the browser is moving, as `document.getAnimations` lists them. */
let running: { playState: string; effect: { pseudoElement: string | null } | null }[] = [];

beforeEach(() => {
  running = [];
  document.getAnimations = () => running as unknown as Animation[];
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('innerWidth', 1200);
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(document, 'getAnimations');
});

describe('canGlide', () => {
  const able = (supports = true, reduced = false) => {
    document.startViewTransition = vi.fn();
    vi.stubGlobal('CSS', { supports: vi.fn(() => supports) });
    stubMatchMedia((q) => reduced && q === REDUCED_MOTION);
  };

  it('is true for a browser that can, for someone happy with motion', () => {
    able();
    expect(canGlide()).toBe(true);
  });

  it('is false without view transitions, their types, or with less motion asked for', () => {
    stubMatchMedia(() => false);
    vi.stubGlobal('CSS', { supports: () => true });
    expect(canGlide()).toBe(false);
    able(false);
    expect(canGlide()).toBe(false);
    able(true, true);
    expect(canGlide()).toBe(false);
    able();
    vi.stubGlobal('CSS', undefined);
    expect(canGlide()).toBe(false);
  });
});

describe('atOnce', () => {
  it('says so only while its change is drawn, even if it throws', () => {
    expect(isAtOnce()).toBe(false);
    const seen: boolean[] = [];
    atOnce(() => seen.push(isAtOnce()));
    expect(seen).toEqual([true]);
    expect(() =>
      atOnce(() => {
        throw new Error('no');
      }),
    ).toThrow('no');
    expect(isAtOnce()).toBe(false);
  });
});

describe('the games on and near the screen', () => {
  it('counts those between the bars as on the screen', () => {
    const box = newBox();
    line(box, 'above', -10);
    line(box, 'top', 10);
    line(box, 'middle', 300);
    line(box, 'under', 745);
    line(box, 'folded', 300, 0);
    expect([...onScreenGames(box)]).toEqual(['top', 'middle']);
  });

  it('gives those within half a screen a layer, and draws their covers at once', () => {
    const box = newBox();
    const far = line(box, 'far', 1300);
    const near = line(box, 'near', 1100);
    const over = line(box, 'over', -450);
    readyNearScreen(box);
    for (const el of [near, over]) {
      expect(el).toHaveAttribute('data-glide-layer');
      expect(el.querySelector('img')).toMatchObject({ loading: 'eager', decoding: 'sync' });
    }
    expect(far).not.toHaveAttribute('data-glide-layer');
  });
});

describe('coversReady', () => {
  it('waits for each picture to decode, a broken one too', async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        decode() {
          asked.push(this.src);
          return this.src === 'b.webp' ? Promise.reject(new Error('broken')) : Promise.resolve();
        }
      },
    );
    await coversReady(['a.webp', 'b.webp']);
    expect(asked).toEqual(['a.webp', 'b.webp']);
  });

  it('gives up after a tenth of a second', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'Image',
      class {
        decode = () => new Promise(() => {});
      },
    );
    let done = false;
    void coversReady(['a.webp']).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(99);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('waits for nothing where pictures cannot be decoded ahead', async () => {
    await expect(coversReady(['a.webp'])).resolves.toBeDefined();
  });
});

describe('a move of the browser’s pictures', () => {
  const moving = () => [{ playState: 'running', effect: { pseudoElement: '::view-transition-group(a)' } }];

  it('is over once the pictures are gone, not only still', async () => {
    vi.useFakeTimers();
    running = moving();
    const ended = vi.fn();
    whenTransitionEnds(ended);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ended).not.toHaveBeenCalled();
    running = [{ playState: 'finished', effect: { pseudoElement: '::view-transition-group(a)' } }];
    await vi.advanceTimersByTimeAsync(50);
    expect(ended).not.toHaveBeenCalled();
    running = [
      { playState: 'running', effect: { pseudoElement: '::before' } },
      { playState: 'running', effect: null },
    ];
    await vi.advanceTimersByTimeAsync(50);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('is taken as over after a second if it never began', async () => {
    vi.useFakeTimers();
    const ended = vi.fn();
    whenTransitionEnds(ended);
    await vi.advanceTimersByTimeAsync(900);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe('slideIn', () => {
  const slides: { el: string; frames: Keyframe[] | PropertyIndexedKeyframes; duration: unknown }[] = [];
  const played = vi.fn();
  const paused = vi.fn();

  beforeEach(() => {
    slides.length = 0;
    played.mockClear();
    paused.mockClear();
    vi.useFakeTimers();
    Element.prototype.animate = function (frames, options) {
      slides.push({
        el: this.id,
        frames: frames as PropertyIndexedKeyframes,
        duration: (options as KeyframeAnimationOptions).duration,
      });
      return { pause: paused, play: played } as unknown as Animation;
    };
  });
  afterEach(() => Reflect.deleteProperty(Element.prototype, 'animate'));

  const arrived = () => {
    const box = newBox();
    line(box, 'was-above', 200);
    line(box, 'stayed', 300);
    line(box, 'was-below', 400);
    line(box, 'new', 500);
    line(box, 'off', 900);
    return box;
  };
  const WAS = ['was-above', 'stayed', 'was-below'];

  it('slides each arrival from the side it comes from, once the browser shows the page', async () => {
    slideIn(arrived(), WAS, new Set(['stayed']), false);
    expect(slides.map((s) => [s.el, (s.frames as { transform: string[] }).transform[0]])).toEqual([
      ['game-was-above', 'translateY(-160px)'],
      ['game-was-below', 'translateY(160px)'],
      ['game-new', 'translateY(160px)'],
    ]);
    expect(slides[0].duration).toBe(420);
    expect(paused).toHaveBeenCalledTimes(3);
    expect(played).not.toHaveBeenCalled();
    running = [{ playState: 'running', effect: { pseudoElement: '::view-transition-new(root)' } }];
    await vi.advanceTimersByTimeAsync(50);
    expect(played).toHaveBeenCalledTimes(3);
  });

  it('slides quicker while typing', () => {
    slideIn(arrived(), WAS, new Set(['stayed']), true);
    expect(slides[0].duration).toBeCloseTo(231);
  });

  it('leaves a phone alone, and a list where nothing stayed', () => {
    vi.stubGlobal('innerWidth', 768);
    slideIn(arrived(), WAS, new Set(['stayed']), false);
    vi.stubGlobal('innerWidth', 769);
    slideIn(arrived(), WAS, new Set(), false);
    expect(slides).toEqual([]);
  });
});

describe('fadeWhereItWas', () => {
  const made: { part: string; frames: unknown; duration: unknown; cancel: ReturnType<typeof vi.fn> }[] = [];
  const cleared = vi.fn();
  const part = (name: string, anims: unknown[] = []) => ({
    getAnimations: () => anims,
    animate: (frames: unknown, options: KeyframeAnimationOptions) => {
      const cancel = vi.fn();
      made.push({ part: name, frames, duration: options.duration, cancel });
      return { cancel };
    },
  });
  class Effect {
    setKeyframes = cleared;
    getKeyframes = () => [{ transform: 'matrix(1, 0, 0, 1, 0, 250)' }];
  }
  const transition = () =>
    ({
      group: part('group', [{ effect: new Effect() }]),
      old: part('old'),
      new: part('new'),
    }) as unknown as ViewTransitionInstance;

  beforeEach(() => {
    made.length = 0;
    cleared.mockClear();
    vi.stubGlobal('KeyframeEffect', Effect);
    vi.stubGlobal(
      'DOMMatrix',
      class {
        f: number;
        constructor(css: string) {
          this.f = Number(/, (\d+)\)$/.exec(css)?.[1] ?? 0);
        }
      },
    );
  });

  it('leaves a game still on the screen to glide', () => {
    line(newBox(), 'azul', 300);
    expect(fadeWhereItWas(transition(), 'azul', false)).toBeUndefined();
    expect(made).toEqual([]);
  });

  it('holds one bound off the screen where it was while it fades, and tidies up after', () => {
    line(newBox(), 'azul', 1000);
    const tidy = fadeWhereItWas(transition(), 'azul', false)!;
    expect(cleared).toHaveBeenCalledWith([]);
    expect(made.map((m) => [m.part, m.duration])).toEqual([
      ['group', 380],
      ['new', 380],
      ['old', 220],
    ]);
    expect(made[0].frames).toEqual([{ transform: 'translate(0px, 250px)' }, { transform: 'translate(0px, 250px)' }]);
    tidy();
    expect(made.every((m) => m.cancel.mock.calls.length === 1)).toBe(true);
  });

  it('is quicker while typing, and reads the cover for one that flips', () => {
    const el = line(newBox(), 'azul', 300);
    el.querySelector('img')!.getBoundingClientRect = () => ({ top: -500, left: 7, height: 100 }) as DOMRect;
    expect(fadeWhereItWas(transition(), 'azul', true, true)).toBeDefined();
    expect(made.map((m) => m.duration)).toEqual([200, 200, 120]);
    expect(made[0].frames).toEqual([{ transform: 'translate(7px, 250px)' }, { transform: 'translate(7px, 250px)' }]);
  });

  it('does nothing without a move to change, or without the game', () => {
    line(newBox(), 'azul', 1000);
    const none = { group: part('group') } as unknown as ViewTransitionInstance;
    expect(fadeWhereItWas(none, 'azul', false)).toBeUndefined();
    expect(fadeWhereItWas(transition(), 'gone', false)).toBeUndefined();
  });
});
