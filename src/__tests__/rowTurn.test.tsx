import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { cloneElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import CardPopup from '../components/CardPopup';
import CoverCarousel from '../components/CoverCarousel';
import { withCover } from '../components/growPopup';
import { onTurn, rowSpot, turnTo, turnedTo } from '../components/openPopup';
import { FilterProvider } from '../context/FilterContext';
import { WishlistFixture } from './helpers/WishlistFixture';
import { CollectionFixture } from './helpers/GamesFixture';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubResizeObserver } from './helpers/stubResizeObserver';

/** A cover's layout box: 48px, at the row's top. */
const WIDTH = 48;
const STEP = 56;

async function renderReel(more?: ReactNode) {
  const reel = render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <CoverCarousel want={false} />
            {more}
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
  // The turning loads after the row.
  await act(() => vi.dynamicImportSettled());
  return reel;
}

/** Gives jsdom's row the layout and the animation a browser would, with each cover at `rowTop`. */
function lay(container: HTMLElement, rowTop = 70) {
  const track = container.querySelector<HTMLElement>('.hero-reel-track')!;
  const items = [...track.querySelectorAll('li')];
  const count = items.length / 2;
  const anim = { currentTime: 0, playbackRate: 1, effect: { getComputedTiming: () => ({ duration: 96000 }) } };
  track.getAnimations = () => [anim as unknown as Animation];
  container.querySelector('.hero-reel-view')!.getBoundingClientRect = () => ({ width: 402 }) as DOMRect;
  for (const [i, item] of items.entries()) {
    Object.defineProperty(item, 'offsetLeft', { value: i * STEP });
    Object.defineProperty(item, 'offsetWidth', { value: WIDTH });
    Object.defineProperty(item, 'offsetTop', { value: 0 });
    Object.defineProperty(item, 'offsetParent', { value: track });
  }
  track.getBoundingClientRect = () => ({ top: rowTop }) as DOMRect;
  return { anim, items, count };
}

/** The place in the middle of the window, in covers from the first. */
function middle(anim: { currentTime: number }, count: number) {
  const half = count * STEP;
  return ((402 - WIDTH) / 2 - (anim.currentTime / 96000 - 1) * half) / STEP;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
  // A frame each 200ms: the turn reads the clock, so fewer frames end the same, and sooner.
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => setTimeout(draw, 200));
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => clearTimeout(frame));
  vi.stubGlobal('innerHeight', 874);
  vi.stubGlobal('innerWidth', 402);
  vi.stubGlobal('CSS', { supports: () => true, escape: (s: string) => s });
  stubMatchMedia(false);
  stubResizeObserver();
});

afterEach(() => {
  cleanup();
  turnTo(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = '';
  Reflect.deleteProperty(document, 'startViewTransition');
  delete document.documentElement.dataset.cover;
  delete document.documentElement.dataset.row;
});

describe('where a pop-up sits under the row', () => {
  it('is below the grown cover, with the rest of the window', async () => {
    const { container } = await renderReel();
    lay(container);
    expect(rowSpot('game-azul')).toEqual({ wide: false, top: 140, maxHeight: 734 });
    vi.stubGlobal('innerWidth', 1470);
    expect(rowSpot('game-azul')).toEqual({ wide: true, top: 138, maxHeight: 712 });
  });

  it('is nowhere without a cover, room, the row on screen, or a liking for motion', async () => {
    const { container } = await renderReel();
    lay(container);
    expect(rowSpot('game-nothing')).toBeNull();
    vi.stubGlobal('innerHeight', 560);
    expect(rowSpot('game-azul')).toBeNull();
    vi.stubGlobal('innerHeight', 874);
    stubMatchMedia((q) => q.includes('reduced-motion'));
    expect(rowSpot('game-azul')).toBeNull();
  });

  it('is nowhere once the row is scrolled off, or under a bar that has stuck', async () => {
    const { container } = await renderReel();
    lay(container, -30);
    expect(rowSpot('game-azul')).toBeNull();
    cleanup();
    lay((await renderReel()).container, 70);
    const bar = document.createElement('div');
    bar.dataset.stickyHeader = '';
    bar.getBoundingClientRect = () => ({ top: 0, bottom: 80, height: 80 }) as DOMRect;
    document.body.append(bar);
    expect(rowSpot('game-azul')).toBeNull();
    // Not yet stuck: it is below the row.
    bar.getBoundingClientRect = () => ({ top: 150, bottom: 230, height: 80 }) as DOMRect;
    expect(rowSpot('game-azul')).not.toBeNull();
  });
});

describe('the row turning', () => {
  it('tells who listens, once for each change', () => {
    const heard = vi.fn();
    const stop = onTurn(heard);
    turnTo('game-azul');
    turnTo('game-azul');
    expect(turnedTo()).toBe('game-azul');
    stop();
    turnTo(null);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('winds the shorter way to the game and sizes the covers', async () => {
    const { container } = await renderReel();
    const { anim, items, count } = lay(container);
    const reel = container.querySelector<HTMLElement>('.hero-reel')!;
    const from = middle(anim, count);
    const index = items.findIndex((li) => li.dataset.anchor === 'game-azul');
    act(() => turnTo('game-azul'));
    expect(reel.dataset.turned).toBe('');
    // Every cover is asked for as the row starts to turn.
    expect(container.querySelector('ul[data-warm]')).not.toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    const place = middle(anim, count);
    expect(((place - index) % count) + 0).toBeCloseTo(0);
    expect(Math.abs(place - from)).toBeLessThanOrEqual(count / 2 + 1e-6);
    // The middle cover of the two copies is the grown one.
    expect(items.filter((li) => li.style.transform.endsWith('scale(1.36)'))).toHaveLength(1);
    expect(items[index].style.getPropertyValue('--dark')).toBe(
      items[index].style.transform.endsWith('scale(1.36)') ? '0' : '0.45',
    );
  });

  it('goes back and rolls on', async () => {
    const { container } = await renderReel();
    const { anim, items } = lay(container);
    const reel = container.querySelector<HTMLElement>('.hero-reel')!;
    act(() => turnTo('game-azul'));
    act(() => void vi.advanceTimersByTime(2000));
    act(() => turnTo(null));
    act(() => void vi.advanceTimersByTime(400));
    expect(reel.dataset.turned).toBeUndefined();
    expect(items.every((li) => !li.getAttribute('style'))).toBe(true);
    expect(anim.playbackRate).toBeLessThan(1);
    act(() => void vi.advanceTimersByTime(1000));
    expect(anim.playbackRate).toBe(1);
  });

  it('rolls on the way it was pulled, and leaves a pull made during the roll-on alone', async () => {
    const { container } = await renderReel();
    const { anim } = lay(container);
    const openAndClose = () => {
      act(() => turnTo('game-azul'));
      act(() => void vi.advanceTimersByTime(2000));
      act(() => turnTo(null));
    };
    anim.playbackRate = -1;
    openAndClose();
    act(() => void vi.advanceTimersByTime(2000));
    expect(anim.playbackRate).toBe(-1);

    // Opened again part-way through a roll-on, it keeps the way.
    openAndClose();
    act(() => void vi.advanceTimersByTime(700));
    expect(anim.playbackRate).toBeGreaterThan(-1);
    openAndClose();
    act(() => void vi.advanceTimersByTime(2000));
    expect(anim.playbackRate).toBe(-1);

    openAndClose();
    act(() => void vi.advanceTimersByTime(700));
    anim.playbackRate = 1;
    act(() => void vi.advanceTimersByTime(2000));
    expect(anim.playbackRate).toBe(1);
  });

  it('centres the game again on a new width, and ignores a width with nothing turned', async () => {
    const { container } = await renderReel();
    const { anim, items, count } = lay(container);
    const index = items.findIndex((li) => li.dataset.anchor === 'game-azul');
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(anim.currentTime).toBe(0);
    act(() => turnTo('game-azul'));
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(((middle(anim, count) - index) % count) + 0).toBeCloseTo(0);
  });

  it('turns to a game opened while the turning was loading, and not once the row has gone', async () => {
    turnTo('game-azul');
    const row = await renderReel();
    const reel = row.container.querySelector<HTMLElement>('.hero-reel')!;
    lay(row.container);
    act(() => turnTo(null));
    act(() => turnTo('game-azul'));
    expect(reel.dataset.turned).toBe('');
    cleanup();
    const gone = await renderReel();
    gone.unmount();
    act(() => turnTo(null));
    act(() => turnTo('game-azul'));
    expect(gone.container.querySelector('[data-turned]')).toBeNull();
  });

  it('does nothing for a game with no cover, or a row with no animation', async () => {
    const { container } = await renderReel();
    const reel = container.querySelector<HTMLElement>('.hero-reel')!;
    act(() => turnTo('game-azul'));
    expect(reel.dataset.turned).toBeUndefined();
    act(() => turnTo(null));
    lay(container);
    act(() => turnTo('game-nothing'));
    expect(reel.dataset.turned).toBeUndefined();
  });
});

const popup = (
  <CardPopup id="p" anchor="game-azul" name="Azul" players="2–4" short="Tiles." kw={[]} onClose={() => {}} />
);

describe('a pop-up over the row', () => {
  it('turns the row, sits below it over a sharp shade, and lets the row go as it goes', async () => {
    lay((await renderReel()).container);
    const open = render(popup);
    expect(turnedTo()).toBe('game-azul');
    const dialog = screen.getByRole('dialog');
    expect(dialog.style.maxHeight).toBe('734px');
    expect(dialog.parentElement!.style.paddingTop).toBe('');
    const shade = document.querySelector('.pick-backdrop')!;
    expect(shade).not.toHaveClass('backdrop-blur-[6px]');
    expect(shade.parentElement).toHaveClass('z-998');

    vi.stubGlobal('innerWidth', 1470);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(dialog.parentElement!.style.paddingTop).toBe('138px');
    expect(dialog.parentElement!.style.alignItems).toBe('flex-start');
    open.unmount();
    expect(turnedTo()).toBeNull();
  });

  it('follows the game it is for, and stops listening as it goes', async () => {
    lay((await renderReel()).container);
    const removed = vi.spyOn(window, 'removeEventListener');
    const open = render(popup);
    open.rerender(cloneElement(popup, { anchor: 'game-pandemic' }));
    expect(turnedTo()).toBe('game-pandemic');
    open.rerender(cloneElement(popup, { anchor: 'game-nothing' }));
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(turnedTo()).toBeNull();
    expect(screen.getByRole('dialog').style.maxHeight).toBe('');
    open.unmount();
    expect(removed).toHaveBeenCalledWith('resize', expect.any(Function));
    removed.mockRestore();
  });

  it('leaves with the row, as when a link in it leaves the page', async () => {
    const page = await renderReel(popup);
    lay(page.container);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(turnedTo()).toBe('game-azul');
    expect(() => page.unmount()).not.toThrow();
    expect(turnedTo()).toBeNull();
  });

  it('opens as before where there is no row', () => {
    render(popup);
    expect(turnedTo()).toBeNull();
    expect(screen.getByRole('dialog').style.maxHeight).toBe('');
    const shade = document.querySelector('.pick-backdrop')!;
    expect(shade).toHaveClass('backdrop-blur-[6px]');
    expect(shade.parentElement).toHaveClass('z-1000');
  });

  it('marks a move that turns the row, so the row gets a picture of its own', async () => {
    document.startViewTransition = vi.fn();
    act(() => withCover(vi.fn(), 'game-azul'));
    expect(document.documentElement.dataset.row).toBeUndefined();
    lay((await renderReel()).container);
    act(() => withCover(vi.fn(), 'game-azul'));
    expect(document.documentElement.dataset.row).toBe('');
    const panel = document.createElement('div');
    panel.dataset.growPanel = 'game-azul';
    document.body.append(panel);
    act(() => turnTo('game-azul'));
    act(() => withCover(vi.fn()));
    expect(document.documentElement.dataset.row).toBe('');
  });
});
