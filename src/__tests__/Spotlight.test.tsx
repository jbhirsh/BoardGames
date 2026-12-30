import { render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Spotlight, { type SpotlightHandle } from '../components/Spotlight';
import { playHop } from '../client/tableSound';
import { SHELF } from './helpers/collection';
import { fakeSpinClock, run } from './helpers/spinClock';
import { stubMatchMedia } from './helpers/stubMatchMedia';

vi.mock('../client/tableSound', () => ({ playHop: vi.fn() }));

// Math.random is pinned to 0, so a spin takes 8 seconds.

function show(count = 15, { sound = true } = {}) {
  const games = SHELF.slice(0, count);
  const ref = createRef<SpotlightHandle>();
  const onLand = vi.fn<(tile: HTMLElement) => void>();
  const winner = games[count - 1]!;
  const view = render(<Spotlight ref={ref} games={games} winner={winner} sound={sound} onLand={onLand} />);
  const grid = view.getByTestId('spotlight');
  const lit = () => [...grid.children].findIndex((tile) => tile.hasAttribute('data-lit'));
  return { ...view, ref, grid, lit, onLand };
}

beforeEach(() => {
  fakeSpinClock();
  // A clock not at zero, so a sum with a wrong sign shows.
  run(5000);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  vi.mocked(playHop).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the spotlight', () => {
  it('starts at once, hops with a note each, and rests on the winner before landing', () => {
    const { grid, lit, onLand } = show();
    expect(grid).toHaveAttribute('aria-hidden', 'true');
    expect(grid.children).toHaveLength(15);
    expect(lit()).toBe(-1);
    run(250);
    expect(lit()).toBeGreaterThanOrEqual(0);
    expect(playHop).toHaveBeenCalledWith(lit());
    run(6850);
    expect(lit()).toBe(14);
    expect(onLand).not.toHaveBeenCalled();
    run(900);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(grid.children[14], false);
  });

  it('skips to where it should be after the tab slept, and lands on time', () => {
    const { grid, lit, onLand } = show();
    // Asleep for 7.5 seconds: the first hop's timer is only now run.
    const began = performance.now();
    const now = vi.spyOn(performance, 'now').mockReturnValue(began + 7500);
    run(250);
    now.mockRestore();
    expect(playHop).toHaveBeenCalledExactlyOnceWith(14);
    expect(lit()).toBe(14);
    run(500);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(grid.children[14], false);
  });

  it('is silent when the sound is off', () => {
    const { onLand } = show(15, { sound: false });
    run(8000);
    expect(onLand).toHaveBeenCalled();
    expect(playHop).not.toHaveBeenCalled();
  });

  it('keeps a plain tile for a game with no cover, two across for a few', () => {
    const bare = { ...SHELF[0]!, img: undefined };
    const { container } = render(<Spotlight ref={createRef()} games={[bare]} winner={bare} sound onLand={() => {}} />);
    expect(container.querySelector('img')).toBeNull();
    expect(
      (container.querySelector('[data-testid="spotlight"]') as HTMLElement).style.getPropertyValue('--phone-cols'),
    ).toBe('2');
  });

  it('brakes when stopped', () => {
    const { ref, grid, onLand } = show();
    run(1000);
    ref.current!.stop();
    run(1400 + 900);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(grid.children[14], false);
    ref.current!.stop();
    run(20_000);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('isn’t made longer by Stop near its end', () => {
    const { ref, onLand } = show();
    run(6500);
    ref.current!.stop();
    run(1500);
    expect(onLand).toHaveBeenCalledTimes(1);
  });

  it('lands at once with less motion asked for, without a note', () => {
    stubMatchMedia(true);
    const { ref, onLand } = show();
    ref.current!.stop();
    run(1);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(expect.anything(), true);
    expect(playHop).not.toHaveBeenCalled();
  });

  it('goes straight to a lone game', () => {
    const { onLand } = show(1);
    run(1);
    expect(onLand).toHaveBeenCalledExactlyOnceWith(expect.anything(), true);
    expect(playHop).not.toHaveBeenCalled();
  });

  it('leaves no timer behind when it goes mid-spin', () => {
    const { unmount, onLand } = show();
    run(1000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(onLand).not.toHaveBeenCalled();
  });
});

describe('how the tiles look', () => {
  const unlit = (grid: HTMLElement) => [...grid.children].find((tile) => !tile.hasAttribute('data-lit'))!;

  it('raises only the lit one, and dims the rest further once it has stopped', () => {
    const { grid } = show();
    expect(unlit(grid)).toHaveClass('opacity-45');
    run(250);
    expect(grid.querySelectorAll('.scale-105')).toHaveLength(1);
    expect(grid.querySelector('.scale-105')).toHaveAttribute('data-lit');
    expect(unlit(grid)).toHaveClass('opacity-45');
    run(6850);
    expect(unlit(grid)).toHaveClass('opacity-15');
  });

  it.each([
    [4, '2', '2'],
    [5, '3', '2'],
    [15, '3', '5'],
  ])('lays %i games out in %s columns and %s rows on a phone', (count, cols, rows) => {
    const { grid } = show(count);
    expect(grid.style.getPropertyValue('--phone-cols')).toBe(cols);
    expect(grid.style.getPropertyValue('--rows')).toBe(rows);
  });

  it('spins anew for a new winner', () => {
    const games = SHELF.slice(0, 5);
    const ref = createRef<SpotlightHandle>();
    const onLand = vi.fn();
    const view = render(<Spotlight ref={ref} games={games} winner={games[4]!} sound onLand={onLand} />);
    view.rerender(<Spotlight ref={ref} games={games} winner={games[1]!} sound onLand={onLand} />);
    run(8000);
    const grid = view.getByTestId('spotlight');
    expect(onLand).toHaveBeenCalledExactlyOnceWith(grid.children[1], false);
  });
});
