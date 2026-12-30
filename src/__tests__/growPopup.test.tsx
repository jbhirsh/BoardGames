import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ViewTransitionInstance } from 'react';
import { growPopup, isGrowing, isShutting, liftRow, withCover } from '../components/growPopup';
import CardPopup from '../components/CardPopup';
import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubResizeObserver } from './helpers/stubResizeObserver';

/** A browser that can move pictures, for someone who didn't ask for less motion. */
function able(reduced = false) {
  document.startViewTransition = vi.fn();
  vi.stubGlobal('CSS', { supports: () => true, escape: (s: string) => s.replace('.', '\\.') });
  stubMatchMedia((q) => reduced && q === REDUCED_MOTION);
}

const rect = (top: number, left: number, width: number, height: number) =>
  ({ top, left, width, height, bottom: top + height, right: left + width }) as DOMRect;

/** A row 72px tall at `top` with its cover, as the list draws one. */
function row(top = 300, cover = true, id = 'game-azul') {
  const el = document.body.appendChild(document.createElement('li'));
  el.id = id;
  el.getBoundingClientRect = () => rect(top, 10, 380, 72);
  if (cover) {
    const img = el.appendChild(document.createElement('img'));
    img.getBoundingClientRect = () => rect(top + 4, 14, 64, 64);
  }
  return el;
}

/** An open pop-up in the page, a sheet from 200px down, with its cover. */
function panel(anchor = 'game-azul') {
  const el = document.body.appendChild(document.createElement('div'));
  el.setAttribute('data-grow-panel', anchor);
  el.style.borderTopLeftRadius = '20px';
  el.getBoundingClientRect = () => rect(200, 0, 400, 600);
  const img = el.appendChild(document.createElement('img'));
  img.setAttribute('data-pop-cover', '');
  img.getBoundingClientRect = () => rect(224, 20, 128, 128);
  return el;
}

/** The browser's pictures, noting what each is asked to do. */
function pictures() {
  const cancel = vi.fn();
  const layer = () => ({ animate: vi.fn<(...args: unknown[]) => { cancel: () => void }>(() => ({ cancel })) });
  const t = { old: layer(), new: layer(), group: layer(), imagePair: layer() };
  const root = vi.fn(() => ({ cancel }));
  document.documentElement.animate = root as unknown as typeof document.documentElement.animate;
  return { t: t as unknown as ViewTransitionInstance, old: t.old, new: t.new, group: t.group, root, cancel };
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 400);
  vi.stubGlobal('innerHeight', 800);
});

afterEach(() => {
  cleanup();
  // A pop-up an earlier test left on its way out.
  growPopup(pictures().t, 'game-azul', false)();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(document.documentElement, 'animate');
});

describe('liftRow', () => {
  it('gives the row its own layer and name, and takes back all but the layer', () => {
    able();
    const el = row(300, true, 'wish-a.b');
    liftRow('wish-a.b', true);
    expect(el.style.getPropertyValue('view-transition-name')).toBe('lift-wish-a\\.b');
    expect(el.style.getPropertyValue('view-transition-class')).toBe('lift');
    expect(el).toHaveAttribute('data-lifted');
    expect(el).toHaveAttribute('data-glide-layer');
    liftRow('wish-a.b', false);
    expect(el.style.getPropertyValue('view-transition-name')).toBe('');
    expect(el.style.getPropertyValue('view-transition-class')).toBe('');
    expect(el).not.toHaveAttribute('data-lifted');
    expect(el).toHaveAttribute('data-glide-layer');
  });

  it('leaves a row that has gone alone', () => {
    expect(() => liftRow('game-gone', true)).not.toThrow();
  });
});

describe('withCover', () => {
  it('lifts the row it opens from, and says the pop-up grows', () => {
    able();
    const el = row();
    const change = vi.fn();
    act(() => withCover(change, 'game-azul'));
    expect(change).toHaveBeenCalledOnce();
    expect(el).toHaveAttribute('data-lifted');
    expect(isGrowing('game-azul')).toBe(true);
    expect(isGrowing('game-catan')).toBe(false);
  });

  it('changes at once, lifting nothing, in a browser that cannot and for less motion', () => {
    const el = row();
    stubMatchMedia(false);
    const change = vi.fn();
    withCover(change, 'game-azul');
    able(true);
    withCover(change, 'game-azul');
    expect(change).toHaveBeenCalledTimes(2);
    expect(el).not.toHaveAttribute('data-lifted');
    expect(isGrowing('game-azul')).toBe(false);
  });

  it("changes at once on the browser's Back, which no transition follows", () => {
    able();
    panel();
    const change = vi.fn();
    vi.spyOn(window, 'event', 'get').mockReturnValue({ type: 'popstate' } as Event);
    withCover(change);
    expect(change).toHaveBeenCalledOnce();
    expect(isShutting('game-azul')).toBe(false);
    vi.restoreAllMocks();
  });

  it('marks the open pop-up as going back, by a close with no row or with its own', () => {
    able();
    panel();
    act(() => withCover(vi.fn()));
    expect(isShutting('game-azul')).toBe(true);
    growPopup(pictures().t, 'game-azul', false)();
    act(() => withCover(vi.fn(), 'game-azul'));
    expect(isShutting('game-azul')).toBe(true);
  });

  it('opens another row while the last pop-up is still on its way out', () => {
    able();
    row(400, true, 'game-catan');
    panel();
    act(() => withCover(vi.fn()));
    act(() => withCover(vi.fn(), 'game-catan'));
    expect(isGrowing('game-catan')).toBe(true);
    expect(isShutting('game-catan')).toBe(false);
  });
});

describe("a move's end after a newer tap", () => {
  it('keeps what a close tapped during the opening measured, so it still goes back', () => {
    able();
    row();
    panel();
    act(() => withCover(vi.fn(), 'game-azul'));
    const opened = growPopup(pictures().t, 'game-azul', true);
    act(() => withCover(vi.fn()));
    opened();
    expect(isShutting('game-azul')).toBe(true);
    const p = pictures();
    growPopup(p.t, 'game-azul', false);
    expect(framesBack(p.group)).toContain('scale(0.5)');
  });

  it("leaves the next pop-up's mark when a way back starts after that tap", () => {
    able();
    row();
    row(400, true, 'game-catan');
    panel();
    act(() => withCover(vi.fn()));
    act(() => withCover(vi.fn(), 'game-catan'));
    growPopup(pictures().t, 'game-azul', false)();
    expect(document.documentElement.dataset.cover).toBe('open');
  });

  it('leaves the row lifted that a tap has just opened again', () => {
    able();
    const el = row();
    panel();
    act(() => withCover(vi.fn()));
    const closed = growPopup(pictures().t, 'game-azul', false);
    act(() => withCover(vi.fn(), 'game-azul'));
    closed();
    expect(el).toHaveAttribute('data-lifted');
    expect(isShutting('game-azul')).toBe(false);
  });
});

/** The transform the pop-up's group ends its way back on. */
const framesBack = (layer: { animate: ReturnType<typeof vi.fn> }) =>
  (layer.animate.mock.calls[0]![0] as { transform: string }[])[1]!.transform;

describe('the mark on <html>', () => {
  const mark = () => document.documentElement.dataset.cover;

  it('names the way, and goes when the move is cleared away', () => {
    able();
    row();
    act(() => withCover(vi.fn(), 'game-azul'));
    expect(mark()).toBe('open');
    panel();
    act(() => withCover(vi.fn()));
    expect(mark()).toBe('shut');
    growPopup(pictures().t, 'game-azul', false)();
    expect(mark()).toBeUndefined();
  });

  it("stays for the next pop-up when the last one's move ends after it starts", () => {
    able();
    row();
    row(400, true, 'game-catan');
    panel();
    act(() => withCover(vi.fn()));
    const done = growPopup(pictures().t, 'game-azul', false);
    act(() => withCover(vi.fn(), 'game-catan'));
    done();
    expect(mark()).toBe('open');
  });

  it('is left off a change that neither opens nor closes a pop-up, and off one made at once', () => {
    able();
    act(() => withCover(vi.fn()));
    expect(mark()).toBeUndefined();
    document.documentElement.dataset.cover = 'open';
    able(true);
    withCover(vi.fn(), 'game-azul');
    expect(mark()).toBeUndefined();
  });
});

describe('growPopup', () => {
  /** The frames the pop-up's layer was given, first and last. */
  const framesOf = (layer: { animate: ReturnType<typeof vi.fn> }, at = 0) =>
    layer.animate.mock.calls[at]![0] as { transform: string; clipPath: string }[];

  it('grows from the row, cover on cover, and clears up after itself', () => {
    able();
    const el = row();
    panel();
    act(() => withCover(vi.fn(), 'game-azul'));
    const p = pictures();
    const done = growPopup(p.t, 'game-azul', true);
    const [small, full] = framesOf(p.new);
    // The panel's cover, 128px at (20, 224), lands on the row's, 64px at (14, 304).
    expect(small!.transform).toBe('translate(4px, 192px) scale(0.5)');
    expect(full!.transform).toBe('translate(0px, 0px) scale(1)');
    expect(full!.clipPath).toBe('inset(200px 0px 0px 0px round 20px 20px 0px 0px)');
    expect(p.new.animate.mock.calls[0]![1]).toMatchObject({ duration: 380 });
    expect(p.root).toHaveBeenCalledWith(expect.anything(), {
      duration: 380,
      easing: 'cubic-bezier(0.3, 0.7, 0.35, 1)',
      fill: 'both',
      pseudoElement: '::view-transition-old(lift-game-azul)',
    });
    done();
    expect(p.cancel).toHaveBeenCalled();
    expect(el).not.toHaveAttribute('data-lifted');
  });

  it('goes back to the row, cut to its size early, fading its picture', () => {
    able();
    row();
    panel();
    act(() => withCover(vi.fn()));
    const p = pictures();
    growPopup(p.t, 'game-azul', false);
    const [full, small] = framesOf(p.group);
    expect(full!.transform).toBe('translate(0px, 0px) scale(1)');
    expect(small!.transform).toBe('translate(4px, 192px) scale(0.5)');
    expect(p.group.animate.mock.calls[1]![1]).toMatchObject({ duration: 340 * 0.42 });
    expect(p.old.animate).toHaveBeenCalledWith(
      { opacity: [1, 0, 0], offset: [0.05, 0.42, 1] },
      { duration: 340, fill: 'both' },
    );
    expect(p.root).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pseudoElement: '::view-transition-new(lift-game-azul)',
      }),
    );
  });

  it('gives a dialog room for its shadow as it grows, with all its corners round', () => {
    able();
    vi.stubGlobal('innerWidth', 1200);
    row();
    panel();
    const p = pictures();
    growPopup(p.t, 'game-azul', true);
    expect(framesOf(p.new)[1]!.clipPath).toBe('inset(140px 740px -60px -60px round 20px 20px 20px 20px)');
  });

  it.each([
    ['has no cover', () => row(300, false)],
    ['is below the screen', () => row(900)],
    ['is above it', () => row(-200)],
    ['has gone', () => undefined],
  ])('only fades when the row %s', (_, draw) => {
    able();
    draw();
    panel();
    const p = pictures();
    growPopup(p.t, 'game-azul', true)();
    expect(p.new.animate).toHaveBeenCalledWith({ opacity: [0, 1] }, { duration: 190, fill: 'both' });
    expect(p.group.animate).not.toHaveBeenCalled();
  });

  it('only fades a pop-up that was never measured', () => {
    able();
    row();
    const p = pictures();
    growPopup(p.t, 'game-azul', false);
    expect(p.old.animate).toHaveBeenCalledWith({ opacity: [1, 0] }, { duration: 170, fill: 'both' });
    expect(p.root).toHaveBeenCalledWith({ opacity: [0, 1] }, expect.objectContaining({ duration: 170 }));
  });
});

describe('CardPopup growing', () => {
  function open(onClose = vi.fn()) {
    stubResizeObserver();
    render(<CardPopup id="p" anchor="game-azul" name="Azul" players="2–4" short="Tiles." kw={[]} onClose={onClose} />);
    return { onClose, panel: screen.getByRole('dialog') };
  }

  it('closes once, at once, however often it is asked, and never slides away first', () => {
    able();
    const { onClose, panel } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    expect(panel.style.transform).toBe('');
  });

  it('rises on its own unless it grows out of a row', () => {
    stubMatchMedia(false);
    expect(open().panel).toHaveClass('animate-sheet-up');
    cleanup();
    able();
    row();
    act(() => withCover(() => {}, 'game-azul'));
    expect(open().panel).not.toHaveClass('animate-sheet-up');
  });

  it('puts the row back in the page under it, and lifts it again as it goes back', () => {
    able();
    const el = row();
    liftRow('game-azul', true);
    open();
    expect(el).not.toHaveAttribute('data-lifted');
    act(() => withCover(vi.fn()));
    cleanup();
    expect(el).toHaveAttribute('data-lifted');
  });

  it('lifts no row when something else takes it away', () => {
    able();
    const el = row();
    open();
    cleanup();
    expect(el).not.toHaveAttribute('data-lifted');
  });
});
