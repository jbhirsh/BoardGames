import { fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Wheel, { type WheelHandle, type WheelLine } from '../components/Wheel';
import { playClack, unlockSound } from '../client/tableSound';
import { fakeSpinClock, run, skipFrames, slowFrames } from './helpers/spinClock';
import { stubMatchMedia } from './helpers/stubMatchMedia';

vi.mock('../client/tableSound', () => ({ playClack: vi.fn(), unlockSound: vi.fn(() => true) }));

// Math.random is pinned to 0, so a spin takes 8 seconds. A line is 60px tall.

const games = (n: number): WheelLine[] =>
  Array.from({ length: n }, (_, i) => ({ key: `g${i}`, name: `Game ${i}`, img: `/art/${i}.webp` }));

function show(lines = games(30), { winner = 7, sound = true } = {}) {
  const ref = createRef<WheelHandle>();
  const onStart = vi.fn();
  const onLand = vi.fn<(picture: HTMLElement) => void>();
  const view = render(
    <Wheel ref={ref} lines={lines} pick={() => winner} sound={sound} onStart={onStart} onLand={onLand} />,
  );
  const box = view.container.firstElementChild as HTMLElement;
  const capture = vi.fn();
  box.setPointerCapture = capture;
  return { ...view, ref, box, capture, onStart, onLand };
}

/** The line in front of the pointers: the face turned neither way. */
const inFront = (box: HTMLElement) =>
  [...box.querySelectorAll<HTMLElement>('.backface-hidden')]
    .find((face) => Math.abs(Number(/rotateX\((.+?)deg/.exec(face.style.transform)![1])) < 10)!
    .querySelector('span')!.textContent;

type Kind = 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel';
function pointer(box: HTMLElement, kind: Kind, at: number, y: number, pointerId = 1) {
  const event = new MouseEvent(kind.toLowerCase(), { bubbles: true, clientY: y });
  Object.defineProperties(event, { timeStamp: { value: at }, pointerId: { value: pointerId } });
  fireEvent(box, event);
}
/** A finger going `dy` px in 40 ms. */
function drag(box: HTMLElement, dy: number, end: Kind = 'pointerUp') {
  pointer(box, 'pointerDown', 0, 100);
  pointer(box, 'pointerMove', 20, 100 + dy / 2);
  pointer(box, end, 40, 100 + dy);
}

beforeEach(() => {
  fakeSpinClock();
  // A clock not at zero, so a sum with a wrong sign shows.
  run(5000);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
  vi.mocked(playClack).mockClear();
  vi.mocked(unlockSound).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the wheel at rest', () => {
  it('shows its lines round the first, hidden from screen readers, and loads their covers', () => {
    const loaded: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          loaded.push(url);
        }
      },
    );
    const { box, onStart } = show();
    expect(box).toHaveAttribute('aria-hidden', 'true');
    expect(inFront(box)).toBe('Game 0');
    expect(loaded).toHaveLength(30);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('keeps a plain tile for a game with no cover, and shows a player’s coloured mark', () => {
    const { box } = show([
      { key: 'a', name: 'Bare' },
      { key: 'b', name: 'Ana', mark: { text: 'A', tone: 'bg-gold' } },
    ]);
    const tiles = [...box.querySelectorAll('.backface-hidden')].map((face) => face.querySelector('b')!);
    expect(tiles.some((t) => !t.hidden && t.textContent === '' && t.classList.contains('bg-bg3'))).toBe(true);
    expect(tiles.some((t) => !t.hidden && t.textContent === 'A' && t.classList.contains('bg-gold'))).toBe(true);
  });

  it('turns a little and back, to show that it moves', () => {
    slowFrames(50);
    const { box } = show();
    const front = () => box.querySelector<HTMLElement>('.backface-hidden')!.style.transform;
    const still = front();
    run(1150);
    expect(front()).not.toBe(still);
    run(600);
    expect(front()).toBe(still);
  });
});

describe('a spin', () => {
  it('starts from the button, clacks, and lands on the winner after its time', () => {
    slowFrames(400);
    const { ref, box, onStart, onLand } = show();
    ref.current!.spin();
    ref.current!.spin();
    expect(onStart).toHaveBeenCalledTimes(1);
    run(7900);
    expect(onLand).not.toHaveBeenCalled();
    expect(playClack).toHaveBeenCalled();
    run(100);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(onLand.mock.calls[0]![0]).toHaveAttribute('src', '/art/7.webp');
    expect(inFront(box)).toBe('Game 7');
  });

  it('lands on a plain tile where the winner has no cover', () => {
    const { ref, onLand } = show([{ key: 'a', name: 'Bare' }], { winner: 0 });
    ref.current!.spin();
    run(8000);
    expect(onLand.mock.calls[0]![0].tagName).toBe('B');
  });

  it('is silent when the sound is off', () => {
    slowFrames();
    const { ref, onLand } = show(games(30), { sound: false });
    ref.current!.spin();
    run(8000);
    expect(onLand).toHaveBeenCalled();
    expect(playClack).not.toHaveBeenCalled();
  });

  it('stops early when braked, on the same winner', () => {
    slowFrames();
    const { ref, box, onLand } = show();
    ref.current!.stop();
    ref.current!.spin();
    run(1000);
    ref.current!.stop();
    run(4100);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(inFront(box)).toBe('Game 7');
  });

  it('isn’t made longer by Stop near its end', () => {
    skipFrames();
    const { ref, onLand } = show();
    ref.current!.spin();
    run(6000);
    ref.current!.stop();
    run(2000);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('ends at once with less motion asked for, without a clack', () => {
    stubMatchMedia(true);
    const { ref, box, onStart, onLand } = show();
    run(800);
    ref.current!.spin();
    expect(onStart).toHaveBeenCalled();
    run(1);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(inFront(box)).toBe('Game 7');
    expect(playClack).not.toHaveBeenCalled();
  });

  it('leaves no timer or frame behind when it goes mid-spin', () => {
    slowFrames(250);
    const { ref, unmount, onLand } = show();
    ref.current!.spin();
    run(1000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(onLand).not.toHaveBeenCalled();
  });
});

describe('a finger', () => {
  it.each([
    ['down', 120],
    ['up', -120],
  ])('flicks it %s, unlocking the sound', (_way, dy) => {
    skipFrames();
    const { box, onStart, onLand } = show();
    drag(box, dy);
    expect(onStart).toHaveBeenCalled();
    run(8000);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(inFront(box)).toBe('Game 7');
    expect(unlockSound).toHaveBeenCalledOnce();
  });

  it('only turns it on a slow drag or a cancelled one, which settles on a line', () => {
    for (const [dy, end] of [
      [4, 'pointerUp'],
      [80, 'pointerCancel'],
    ] as const) {
      const { box, onStart, unmount } = show(games(30), { sound: false });
      drag(box, dy, end);
      run(1000);
      expect(onStart).not.toHaveBeenCalled();
      expect(inFront(box)).toBe(dy > 30 ? 'Game 1' : 'Game 0');
      unmount();
    }
    expect(unlockSound).not.toHaveBeenCalled();
  });

  it('leaves the other buttons alone, and lets go when the pointer is taken away', () => {
    const { box, onStart } = show();
    const press = (kind: string, y: number, button = 0) => {
      const event = new MouseEvent(kind, { bubbles: true, clientY: y, button });
      Object.defineProperties(event, { timeStamp: { value: 0 }, pointerId: { value: 1 } });
      fireEvent(box, event);
    };
    // A right click, whose release a menu would swallow.
    press('pointerdown', 100, 2);
    press('pointermove', 400);
    run(100);
    expect(inFront(box)).toBe('Game 0');
    press('pointerdown', 100);
    press('lostpointercapture', 100);
    press('pointermove', 400);
    run(100);
    expect(inFront(box)).toBe('Game 0');
    drag(box, 120);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('does nothing to a spin under way, nor does a second finger', () => {
    const { box, ref, onStart } = show();
    pointer(box, 'pointerMove', 0, 500);
    pointer(box, 'pointerUp', 0, 500);
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerMove', 20, 400, 2);
    pointer(box, 'pointerUp', 20, 400, 2);
    expect(onStart).not.toHaveBeenCalled();
    pointer(box, 'pointerUp', 40, 100);
    ref.current!.spin();
    drag(box, 120);
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});

const faces = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('.backface-hidden')];
const angle = (face: HTMLElement) => Number(/rotateX\((.+?)deg/.exec(face.style.transform)![1]);
/** The face nearest the pointers: its line, how far it's turned, and how solid it is. */
function nearest(box: HTMLElement) {
  const face = faces(box).reduce((a, b) => (Math.abs(angle(a)) <= Math.abs(angle(b)) ? a : b));
  return [
    face.querySelector('span')!.textContent,
    Number(angle(face).toFixed(2)),
    Number(Number(face.style.opacity).toFixed(3)),
  ];
}
const flaps = (box: HTMLElement) =>
  [...box.querySelectorAll<SVGElement>('[data-flap]')].map((flap) =>
    Number(/rotate\((.+?)deg/.exec(flap.style.transform)![1]).toFixed(2),
  );
const clacks = () => vi.mocked(playClack).mock.calls.map(([volume]) => Number(volume!.toFixed(3)));

describe('the drum as drawn', () => {
  it('has a pointer each side, facing in', () => {
    const { box } = show();
    const [left, right] = [...box.querySelectorAll('[data-flap]')];
    expect(left).toHaveClass('left-0.5', 'origin-left');
    expect(right).toHaveClass('right-0.5', 'origin-right');
    expect(left!.querySelector('path')).toHaveAttribute('d', 'M2 3 L26 14 L2 25 Z');
    expect(right!.querySelector('path')).toHaveAttribute('d', 'M26 3 L2 14 L26 25 Z');
    expect(box.querySelector('img')).toHaveAttribute('draggable', 'false');
  });

  it('turns each line 20 degrees from the next, fading those round the sides', () => {
    const { box } = show();
    expect(faces(box).map((f) => [f.querySelector('span')!.textContent, angle(f)])).toEqual(
      [0, 1, 2, 3, 4, 5, 25, 26, 27, 28, 29].map((n, k) => [`Game ${n % 30}`, (k <= 5 ? k : k - 11) * 20]),
    );
    expect(faces(box).map((f) => Number(Number(f.style.opacity).toFixed(3)))).toMatchInlineSnapshot(`
      [
        1.05,
        0.975,
        0.758,
        0.425,
        0.017,
        0,
        0,
        0.017,
        0.425,
        0.758,
        0.975,
      ]
    `);
    expect(flaps(box)).toEqual(['0.00', '0.00']);
  });

  it('shows a cover where there is one, and loads only those there are', () => {
    const loaded: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          loaded.push(url);
        }
      },
    );
    const { box } = show([
      { key: 'a', name: 'Bare' },
      { key: 'b', name: 'Covered', img: '/art/b.webp' },
    ]);
    expect(loaded).toEqual(['/art/b.webp']);
    const [bare, covered] = faces(box);
    expect(bare!.querySelector('img')).not.toBeVisible();
    expect(bare!.querySelector('img')).not.toHaveAttribute('src');
    expect(bare!.querySelector('b')).not.toHaveAttribute('hidden');
    expect(covered!.querySelector('img')).toBeVisible();
    expect(covered!.querySelector('b')).toHaveAttribute('hidden');
  });

  it('takes new lines as they are given', () => {
    const { box, ref, rerender } = show();
    rerender(
      <Wheel ref={ref} lines={[{ key: 'z', name: 'Zed' }]} pick={() => 0} sound onStart={vi.fn()} onLand={vi.fn()} />,
    );
    expect(nearest(box)[0]).toBe('Zed');
  });
});

describe('the nudge', () => {
  it('turns under half a line and back, clacking nothing, then draws no more', () => {
    const { box } = show();
    const seen = [];
    for (const ms of [700, 100, 350, 350, 200]) {
      run(ms);
      seen.push(nearest(box));
    }
    expect(seen).toMatchInlineSnapshot(`
      [
        [
          "Game 0",
          0,
          1.05,
        ],
        [
          "Game 0",
          2.84,
          1.048,
        ],
        [
          "Game 0",
          9,
          1.035,
        ],
        [
          "Game 0",
          3.2,
          1.048,
        ],
        [
          "Game 0",
          0,
          1.05,
        ],
      ]
    `);
    expect(vi.getTimerCount()).toBe(0);
    expect(clacks()).toEqual([]);
  });

  it('is given up once a finger has been on the wheel', () => {
    const { box } = show();
    drag(box, 0);
    run(1150);
    expect(nearest(box).slice(0, 2)).toEqual(['Game 0', 0]);
  });

  it('is left out with less motion asked for', () => {
    stubMatchMedia(true);
    const { box } = show();
    run(1150);
    expect(nearest(box).slice(0, 2)).toEqual(['Game 0', 0]);
  });

  it('never interrupts a spin', () => {
    const { ref, box } = show();
    run(400);
    ref.current!.spin();
    run(1150);
    expect(nearest(box)[0]).not.toBe('Game 0');
  });
});

describe('a spin, frame by frame', () => {
  it('winds back, rolls with a clack a line, settles and comes to rest', () => {
    slowFrames();
    const { ref, box } = show();
    ref.current!.spin();
    const seen = [];
    let was = 0;
    for (const at of [128, 256, 400, 1000, 3000, 6000, 6448, 6560, 6700, 7600]) {
      run(at - was);
      was = at;
      seen.push({ at, front: nearest(box), flaps: flaps(box) });
    }
    expect(seen).toMatchInlineSnapshot(`
      [
        {
          "at": 128,
          "flaps": [
            "0.00",
            "0.00",
          ],
          "front": [
            "Game 0",
            4.11,
            1.047,
          ],
        },
        {
          "at": 256,
          "flaps": [
            "0.00",
            "0.00",
          ],
          "front": [
            "Game 0",
            6.66,
            1.042,
          ],
        },
        {
          "at": 400,
          "flaps": [
            "24.00",
            "-24.00",
          ],
          "front": [
            "Game 2",
            3.12,
            1.048,
          ],
        },
        {
          "at": 1000,
          "flaps": [
            "24.00",
            "-24.00",
          ],
          "front": [
            "Game 10",
            6.67,
            1.042,
          ],
        },
        {
          "at": 3000,
          "flaps": [
            "5.75",
            "-5.75",
          ],
          "front": [
            "Game 26",
            -5.95,
            1.043,
          ],
        },
        {
          "at": 6000,
          "flaps": [
            "0.00",
            "-0.00",
          ],
          "front": [
            "Game 7",
            -3.81,
            1.047,
          ],
        },
        {
          "at": 6448,
          "flaps": [
            "0.00",
            "-0.00",
          ],
          "front": [
            "Game 7",
            -5.53,
            1.044,
          ],
        },
        {
          "at": 6560,
          "flaps": [
            "0.00",
            "-0.00",
          ],
          "front": [
            "Game 7",
            -5.73,
            1.044,
          ],
        },
        {
          "at": 6700,
          "flaps": [
            "0.00",
            "-0.00",
          ],
          "front": [
            "Game 7",
            -5.94,
            1.043,
          ],
        },
        {
          "at": 7600,
          "flaps": [
            "0.00",
            "-0.00",
          ],
          "front": [
            "Game 7",
            0,
            1.05,
          ],
        },
      ]
    `);
    const volumes = clacks();
    expect(volumes.length).toMatchInlineSnapshot(`31`);
    expect(volumes.slice(0, 6)).toMatchInlineSnapshot(`
      [
        0.604,
        0.609,
        0.614,
        0.619,
        0.624,
        0.63,
      ]
    `);
    expect(volumes.slice(-6)).toMatchInlineSnapshot(`
      [
        0.997,
        1,
        1,
        1,
        1,
        1,
      ]
    `);
    run(900);
    expect(flaps(box)).toEqual(['0.00', '0.00']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('brakes where it was stopped, however late it was started', () => {
    slowFrames();
    const { ref, box, onLand } = show();
    run(2000);
    ref.current!.spin();
    run(1000);
    ref.current!.stop();
    run(100);
    expect(nearest(box)).toMatchInlineSnapshot(`
      [
        "Game 11",
        3.83,
        1.047,
      ]
    `);
    run(4000);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('forgets the landing a brake replaced', () => {
    skipFrames();
    const { ref, onLand } = show();
    ref.current!.spin();
    run(1000);
    ref.current!.stop();
    run(4100);
    ref.current!.spin();
    run(2900);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('keeps a short list in order round its winner', () => {
    skipFrames();
    const { ref, box } = show(games(3), { winner: 1 });
    ref.current!.spin();
    run(8000);
    expect(faces(box).map((f) => f.querySelector('span')!.textContent)).toMatchInlineSnapshot(`
      [
        "Game 0",
        "Game 1",
        "Game 2",
        "Game 0",
        "Game 1",
        "Game 2",
        "Game 0",
        "Game 2",
        "Game 0",
        "Game 1",
        "Game 2",
      ]
    `);
  });

  it('keeps a short list in order when braked', () => {
    slowFrames();
    const { ref, box, onLand } = show(games(3), { winner: 1 });
    ref.current!.spin();
    run(1000);
    ref.current!.stop();
    run(4500);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(faces(box).map((f) => f.querySelector('span')!.textContent)).toMatchInlineSnapshot(`
      [
        "Game 1",
        "Game 2",
        "Game 0",
        "Game 1",
        "Game 2",
        "Game 0",
        "Game 2",
        "Game 0",
        "Game 1",
        "Game 2",
        "Game 0",
      ]
    `);
  });

  it('has nothing to watch with one line to land on, so lands at once and silently', () => {
    const { ref, onLand } = show(games(1), { winner: 0 });
    ref.current!.spin();
    run(1);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(expect.anything(), true);
    expect(clacks()).toEqual([]);
  });

  it('asks for no frame with less motion asked for', () => {
    stubMatchMedia(true);
    const { ref } = show();
    ref.current!.spin();
    expect(vi.getTimerCount()).toBe(1);
    run(800);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('a finger on it', () => {
  it('turns it line for line while down, keeping hold of the pointer', () => {
    const { box, capture } = show(games(30), { sound: false });
    pointer(box, 'pointerDown', 0, 100);
    expect(capture).toHaveBeenCalledWith(1);
    pointer(box, 'pointerMove', 20, 130);
    run(20);
    expect(nearest(box)).toMatchInlineSnapshot(`
      [
        "Game 0",
        -10,
        1.031,
      ]
    `);
    pointer(box, 'pointerMove', 30, 400, 2);
    run(20);
    expect(nearest(box)[0]).toBe('Game 0');
    pointer(box, 'pointerUp', 40, 400, 2);
    pointer(box, 'pointerMove', 50, 160);
    run(20);
    expect(nearest(box).slice(0, 2)).toEqual(['Game 1', 0]);
  });

  it('eases to the nearest line when let go slowly, then draws no more', () => {
    const { box } = show();
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerMove', 900, 124);
    run(20);
    pointer(box, 'pointerUp', 1000, 124);
    run(100);
    expect(nearest(box)).toMatchInlineSnapshot(`
      [
        "Game 0",
        -1.86,
        1.049,
      ]
    `);
    run(400);
    expect(nearest(box).slice(0, 2)).toEqual(['Game 0', 0]);
    run(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets go when the touch is cancelled', () => {
    const { box } = show();
    drag(box, 80, 'pointerCancel');
    run(400);
    pointer(box, 'pointerMove', 500, 400);
    run(100);
    expect(nearest(box).slice(0, 2)).toEqual(['Game 1', 0]);
  });

  it('is judged by its last tenth of a second', () => {
    const { box, onStart } = show();
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerMove', 950, 100);
    pointer(box, 'pointerMove', 980, 160);
    pointer(box, 'pointerUp', 1000, 220);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('can flick with no move between down and up', () => {
    const { box, onStart } = show();
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerUp', 40, 220);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('is no longer heard once the wheel goes, and leaves no frame behind', () => {
    const { box, unmount } = show();
    const off = vi.spyOn(box, 'removeEventListener');
    pointer(box, 'pointerDown', 0, 100);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(off.mock.calls.map(([type]) => type)).toEqual([
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ]);
  });
});

describe('what is left behind', () => {
  it('leaves no nudge to come when it goes at once', () => {
    const { unmount } = show();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('loads the covers of lines given later', () => {
    const loaded: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          loaded.push(url);
        }
      },
    );
    const { ref, rerender } = show(games(2));
    rerender(<Wheel ref={ref} lines={games(3)} pick={() => 0} sound onStart={vi.fn()} onLand={vi.fn()} />);
    expect(loaded).toEqual(['/art/0.webp', '/art/1.webp', '/art/0.webp', '/art/1.webp', '/art/2.webp']);
  });

  it('lets the pointers fall still after a drag over a line', () => {
    const { box } = show();
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerMove', 900, 140);
    run(20);
    pointer(box, 'pointerUp', 1000, 140);
    run(1000);
    // A hundredth of the full 24 degrees is as still as they get.
    expect(Math.max(...flaps(box).map((deg) => Math.abs(Number(deg))))).toBeLessThanOrEqual(0.24);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('tips the pointers the way the drum goes', () => {
    const { box } = show();
    pointer(box, 'pointerDown', 0, 100);
    pointer(box, 'pointerMove', 900, 40);
    run(20);
    const [down] = flaps(box).map(Number);
    pointer(box, 'pointerMove', 920, 160);
    run(20);
    expect(down).toBeLessThan(-10);
    expect(Number(flaps(box)[0])).toBeGreaterThan(10);
  });

  it('keeps a short list’s order round the winner, wherever it is stopped', () => {
    skipFrames();
    for (const at of [500, 1500, 2500, 3500]) {
      const { ref, box, unmount } = show(games(3), { winner: 2 });
      ref.current!.spin();
      run(at);
      ref.current!.stop();
      run(8000);
      const names = faces(box).map((f) => f.querySelector('span')!.textContent);
      const centre = faces(box).findIndex((f) => Math.abs(angle(f)) < 1);
      expect(names[centre]).toBe('Game 2');
      expect([names.at(centre - 1), names[(centre + 1) % 11]]).toEqual(['Game 1', 'Game 0']);
      unmount();
    }
  });
});
