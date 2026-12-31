import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import WallZoom from '../components/WallZoom';
import type { AzulWall } from '../utils/azulWall';
import { CollectionFixture } from './helpers/GamesFixture';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// A round's wall, large: what it shows, and its way out of and back into the sheet's small one.

const WALL: AzulWall = [0, 1, 2, 3, 4].map((row) => [0, 1, 2, 3, 4].map((col) => row === 0 && col < 2));

const fades: unknown[] = [];

/** Puts the pop-up, its wall and the sheet's small wall each in a place of their own. */
function stubPlaces(small: Element) {
  const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, left: x, top: y });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === small) return at(40, 500, 30, 30) as DOMRect;
    if (this.getAttribute('role') === 'dialog') return at(20, 200, 360, 400) as DOMRect;
    return at(36, 260, 300, 300) as DOMRect;
  });
}

/** The browser's `animate`, which jsdom lacks. Each move finishes when the test says. */
function stubAnimate() {
  fades.length = 0;
  const moves: { frames: Keyframe[]; options: KeyframeAnimationOptions; end: () => void; cancel: () => void }[] = [];
  Element.prototype.animate = vi.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
    let end = () => {};
    const finished = new Promise<void>((done) => (end = done));
    const cancel = vi.fn();
    // The backdrop's fade has keyframes by property, not a list.
    if (Array.isArray(frames)) moves.push({ frames, options, end, cancel });
    else fades.push(frames);
    return { finished, cancel } as unknown as Animation;
  });
  return moves;
}

const zoom = (from: Element, onClose: () => void) => (
  <CollectionFixture>
    <WallZoom wall={WALL} title="Ana, round 1" from={from} onClose={onClose} />
  </CollectionFixture>
);
const show = (onClose = vi.fn(), from: Element = document.createElement('span')) => {
  const view = render(zoom(from, onClose));
  return { onClose, again: (next: Element) => view.rerender(zoom(next, onClose)) };
};
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }));

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a round’s wall, large', () => {
  it('names the player and round, and shows which spaces hold a tile', () => {
    stubMatchMedia(false);
    show();
    expect(screen.getByRole('dialog', { name: 'Ana, round 1' })).toBeInTheDocument();
    const spaces = screen.getByRole('img', { name: 'Ana, round 1: the wall' }).children;
    expect([...spaces].map((s) => s.hasAttribute('data-tiled'))).toEqual(WALL.flat());
  });

  it('closes at once for someone who asked for less motion', () => {
    stubMatchMedia(true);
    const moves = stubAnimate();
    const { onClose } = show();
    close();
    expect(onClose).toHaveBeenCalledOnce();
    expect(moves).toEqual([]);
  });

  it('grows from the small wall, and is gone only once it has shrunk back', async () => {
    stubMatchMedia(false);
    const moves = stubAnimate();
    const { onClose } = show();
    expect(moves.map((m) => m.options.duration)).toEqual([380]);
    // Not waitFor, which looks only every 50 ms.
    await act(() => Promise.resolve(moves[0].end()));
    // Left filled, it would clip the pop-up's shadow.
    expect(moves[0].cancel).toHaveBeenCalled();

    close();
    close();
    expect(moves.map((m) => m.options.duration)).toEqual([380, 340]);
    expect(moves[1].frames).toEqual([...moves[0].frames].reverse());
    expect(onClose).not.toHaveBeenCalled();
    await act(() => Promise.resolve(moves[1].end()));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('lays its wall over the small one, and the dimmed page fades with it', () => {
    stubMatchMedia(false);
    const moves = stubAnimate();
    const small = document.createElement('span');
    stubPlaces(small);
    show(vi.fn(), small);
    // The wall is 16px in and 60px down the pop-up, and a tenth of its size on the sheet.
    expect(moves[0].frames).toEqual([
      {
        transform: 'translate(18.4px, 294px) scale(0.1)',
        clipPath: 'inset(60px 44px 40px 16px round 8px)',
      },
      { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 16px)' },
    ]);
    expect(screen.getByRole('dialog').style.transformOrigin).not.toBe('');
    close();
    expect(fades).toEqual([{ opacity: [0, 1] }, { opacity: [1, 0] }]);
  });

  it('grows again out of another small wall', () => {
    stubMatchMedia(false);
    const moves = stubAnimate();
    const { again } = show();
    again(document.createElement('span'));
    expect(moves).toHaveLength(2);
  });
});
