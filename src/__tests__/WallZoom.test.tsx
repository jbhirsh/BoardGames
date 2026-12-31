import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import WallZoom from '../components/WallZoom';
import type { AzulWall } from '../utils/azulWall';
import { CollectionFixture } from './helpers/GamesFixture';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// A round's wall, large: what it shows, and its way out of and back into the sheet's small one.

const WALL: AzulWall = [0, 1, 2, 3, 4].map((row) => [0, 1, 2, 3, 4].map((col) => row === 0 && col < 2));

/** The browser's `animate`, which jsdom lacks. Each move finishes when the test says. */
function stubAnimate() {
  const moves: { frames: Keyframe[]; options: KeyframeAnimationOptions; end: () => void; cancel: () => void }[] = [];
  Element.prototype.animate = vi.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
    let end = () => {};
    const finished = new Promise<void>((done) => (end = done));
    const cancel = vi.fn();
    // The backdrop's fade has keyframes by property, not a list.
    if (Array.isArray(frames)) moves.push({ frames, options, end, cancel });
    return { finished, cancel } as unknown as Animation;
  });
  return moves;
}

const show = (onClose = vi.fn()) => {
  const from = document.createElement('span');
  render(
    <CollectionFixture>
      <WallZoom wall={WALL} title="Ana, round 1" from={from} onClose={onClose} />
    </CollectionFixture>,
  );
  return onClose;
};
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }));

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.unstubAllGlobals();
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
    const onClose = show();
    close();
    expect(onClose).toHaveBeenCalledOnce();
    expect(moves).toEqual([]);
  });

  it('grows from the small wall, and is gone only once it has shrunk back', async () => {
    stubMatchMedia(false);
    const moves = stubAnimate();
    const onClose = show();
    expect(moves.map((m) => m.options.duration)).toEqual([380]);
    moves[0].end();
    // Left filled, it would clip the pop-up's shadow.
    await waitFor(() => expect(moves[0].cancel).toHaveBeenCalled());

    close();
    close();
    expect(moves.map((m) => m.options.duration)).toEqual([380, 340]);
    expect(moves[1].frames).toEqual([...moves[0].frames].reverse());
    expect(onClose).not.toHaveBeenCalled();
    moves[1].end();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});
