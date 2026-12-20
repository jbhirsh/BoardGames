import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WheelPanel from '../components/firstPlayer/WheelPanel';
import { spin } from '../utils/firstPlayer';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The wheel (components/firstPlayer/WheelPanel.tsx): its slices' geometry
// and colours, the result it lands on, and the frame-by-frame turn, with
// the frames and the clock under the test's hand.

const sounds = vi.hoisted(() => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  unlockSound: vi.fn(() => true),
}));
vi.mock('../client/tableSound', () => sounds);

/** A point on the wheel, from its centre (170, 170), by a different formula from the component's. */
const at = (deg: number, r: number) => [
  170 + r * Math.sin((deg * Math.PI) / 180),
  170 - r * Math.cos((deg * Math.PI) / 180),
];
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);

const slices = (c: HTMLElement) => Array.from(c.querySelectorAll('path')).slice(0, -1);
const labels = (c: HTMLElement) => Array.from(c.querySelectorAll('text'));
const rotor = (c: HTMLElement) => c.querySelector('g')!.getAttribute('transform');

describe('the wheel drawn at rest', () => {
  beforeEach(() => stubMatchMedia((q) => q.includes('reduced-motion')));
  afterEach(() => vi.clearAllMocks());

  it('draws a slice to each player from the top, clockwise, numbered, each in the next of the six pastels', () => {
    const { container } = render(<WheelPanel players={4} teams={0} sound random={() => 0} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    const paths = slices(container);
    expect(paths).toHaveLength(4);
    paths.forEach((p, i) => {
      const [x0, y0] = at(i * 90, 150);
      const [x1, y1] = at((i + 1) * 90, 150);
      const n = numbers(p.getAttribute('d')!);
      expect(n.slice(0, 2)).toEqual([170, 170]);
      expect(n[2]).toBeCloseTo(x0!, 6);
      expect(n[3]).toBeCloseTo(y0!, 6);
      expect(n.slice(4, 8)).toEqual([150, 150, 0, 0]);
      expect(n[8]).toBe(1);
      expect(n[9]).toBeCloseTo(x1!, 6);
      expect(n[10]).toBeCloseTo(y1!, 6);
      expect(p).toHaveClass(`fill-team-${(i % 6) + 1}`, 'stroke-surface');
    });
    labels(container).forEach((t, i) => {
      const [tx, ty] = at((i + 0.5) * 90, 150 * 0.6);
      expect(t).toHaveTextContent(String(i + 1));
      expect(Number(t.getAttribute('x'))).toBeCloseTo(tx!, 6);
      expect(Number(t.getAttribute('y'))).toBeCloseTo(ty! + 10.8, 6);
      expect(t.getAttribute('font-size')).toBe('30');
      expect(t).toHaveClass(i === 0 ? 'fill-team-1-ink' : 'fill-black');
    });
  });

  it('says the pick landed once the wheel stops on it', () => {
    const onPicked = vi.fn();
    render(<WheelPanel players={4} teams={0} sound={false} random={() => 0} onPicked={onPicked} />);
    expect(onPicked).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(onPicked).toHaveBeenCalledOnce();
  });

  it('draws the pointer at the top and the hub in the middle', () => {
    const { container } = render(<WheelPanel players={4} teams={0} sound random={() => 0} />);
    const pointer = Array.from(container.querySelectorAll('path')).at(-1)!;
    expect(pointer.getAttribute('d')).toBe('M158 4 L182 4 L170 28 Z');
    const hub = container.querySelector('circle')!;
    expect([hub.getAttribute('cx'), hub.getAttribute('cy')]).toEqual(['170', '170']);
  });

  it('sets the arc flag only for a slice bigger than half the wheel', () => {
    const flag = (players: number) => {
      const { container, unmount } = render(<WheelPanel players={players} teams={0} sound random={() => 0} />);
      const f = numbers(slices(container)[0]!.getAttribute('d')!)[7];
      unmount();
      return f;
    };
    expect(flag(1)).toBe(1);
    expect(flag(2)).toBe(0);
    expect(flag(3)).toBe(0);
  });

  it('makes the numbers smaller for more than 12 players, and not at 12', () => {
    const size = (players: number) => {
      const { container, unmount } = render(<WheelPanel players={players} teams={0} sound random={() => 0} />);
      const t = labels(container)[0]!;
      const [, ty] = at(0.5 * (360 / players), 150 * 0.6);
      const out = [t.getAttribute('font-size'), Math.round(Number(t.getAttribute('y')) - ty!)];
      unmount();
      return out;
    };
    expect(size(12)).toEqual(['30', 11]);
    expect(size(13)).toEqual(['22', 8]);
  });

  it("colours a team game's slices by team, lettered, in dark text, white on the first team's violet", () => {
    const { container } = render(<WheelPanel players={3} teams={3} sound random={() => 0.3} />);
    slices(container).forEach((p, i) => {
      expect(p).toHaveClass(`fill-team-${i + 1}`);
    });
    labels(container).forEach((t, i) => {
      expect(t.textContent).toBe('ABC'[i]);
      expect(t).toHaveClass(i === 0 ? 'fill-team-1-ink' : 'fill-black');
    });
  });

  it('lists the teams, each with its colour, as coloured name tiles above the wheel of a team game only', () => {
    const { container, rerender } = render(<WheelPanel players={3} teams={3} sound random={() => 0.3} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Team A', 'Team B', 'Team C']);
    items.forEach((li, i) => expect(li).toHaveClass(`bg-team-${i + 1}`));
    rerender(<WheelPanel players={3} teams={0} sound random={() => 0.3} />);
    expect(container.querySelector('li')).toBeNull();
  });

  it('reuses the six team colours for no team beyond them', () => {
    const { container } = render(<WheelPanel players={6} teams={6} sound random={() => 0.5} />);
    const classes = new Set(slices(container).map((p) => Array.from(p.classList).find((c) => c.startsWith('fill-'))));
    expect(classes).toEqual(
      new Set(['fill-team-1', 'fill-team-2', 'fill-team-3', 'fill-team-4', 'fill-team-5', 'fill-team-6']),
    );
  });
});

describe('a spin with less motion', () => {
  beforeEach(() => stubMatchMedia((q) => q.includes('reduced-motion')));
  afterEach(() => vi.clearAllMocks());

  it('jumps to the winner: its slice lit and dark, the wheel at its angle, the chime once', () => {
    const random = () => 0.6;
    const pick = spin(5, random);
    const { container } = render(<WheelPanel players={5} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(`Player ${pick.index + 1} goes first`);
    expect(rotor(container)).toBe(`rotate(${pick.degrees % 360} 170 170)`);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(sounds.playTick).not.toHaveBeenCalled();
    slices(container).forEach((p, i) => {
      const colour = `fill-team-${(i % 6) + 1}`;
      expect(p).toHaveClass(i === pick.index ? colour : `${colour}/35`);
    });
    labels(container).forEach((t, i) => {
      if (i !== pick.index) expect(t).toHaveClass('fill-text');
      else expect(t).toHaveClass(i === 0 ? 'fill-team-1-ink' : 'fill-black');
    });
  });

  it('names the winning team in a team game, by its own name', () => {
    const random = () => 0.6;
    const pick = spin(4, random);
    render(<WheelPanel players={4} teams={4} sound random={random} teamNames={['', 'Owls', '', '']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      `${['Team A', 'Owls', 'Team C', 'Team D'][pick.index]} goes first`,
    );
  });

  it('stays quiet when sound is off', () => {
    render(<WheelPanel players={4} teams={0} sound={false} random={() => 0.6} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });
});

describe('the Start the timer link', () => {
  beforeEach(() => stubMatchMedia((q) => q.includes('reduced-motion')));
  afterEach(() => vi.clearAllMocks());
  const isMain = (b: HTMLElement) => b.classList.contains('bg-blue-fill') && !b.classList.contains('bg-surface');
  const isQuiet = (b: HTMLElement) => b.classList.contains('bg-surface') && !b.classList.contains('bg-blue-fill');

  it('comes only after a pick, beside a quiet Spin again, going to the timer', () => {
    render(
      <MemoryRouter>
        <WheelPanel players={4} teams={0} sound={false} random={() => 0.6} timerHref="/timer/mysterium" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    expect(isMain(screen.getByRole('button', { name: 'Spin' }))).toBe(true);
    // Before a pick Spin is the full-size button; the pair after it is compact.
    expect(screen.getByRole('button', { name: 'Spin' })).toHaveClass('h-16', 'w-full');
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('link', { name: /Start the timer/ })).toHaveAttribute('href', '/timer/mysterium');
    expect(isQuiet(screen.getByRole('button', { name: 'Spin again' }))).toBe(true);
    expect(screen.getByRole('button', { name: 'Spin again' })).toHaveClass('h-8');
    expect(screen.queryByRole('button', { name: 'Spin' })).not.toBeInTheDocument();
  });

  it('is not offered for a game with no timer, which keeps its main Spin', () => {
    render(
      <MemoryRouter>
        <WheelPanel players={4} teams={0} sound={false} random={() => 0.6} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    expect(isMain(screen.getByRole('button', { name: 'Spin' }))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Spin again' })).not.toBeInTheDocument();
  });
});

describe('the result line', () => {
  it('is on screen before any spin, with its height, so a winner pushes nothing down', () => {
    stubMatchMedia(() => false);
    render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    const line = screen.getByRole('status');
    expect(line).toBeEmptyDOMElement();
    expect(line).toHaveClass('h-6');
  });
});

describe('a spin frame by frame', () => {
  let frames: Array<(now: number) => void>;
  let cancelled: number[];
  let clock: number;
  beforeEach(() => {
    stubMatchMedia(() => false);
    frames = [];
    cancelled = [];
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => cancelled.push(id));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });
  const frame = (ms: number) => act(() => frames.shift()!(1000 + ms));
  const random = () => 0.6;

  it('eases out over its own 5.6 seconds, ticking once for each new slice and chiming at the end', () => {
    const pick = spin(4, random);
    const { container } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(frames).toHaveLength(1);

    frame(0);
    expect(rotor(container)).toBe('rotate(0 170 170)');
    expect(sounds.playTick).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);

    // Half the time (this random's spin lasts 5.6 seconds): 31/32 of the way, as the ease slows for the end.
    frame(2800);
    const half = pick.degrees * (31 / 32);
    expect(rotor(container)).toBe(`rotate(${half} 170 170)`);
    expect(sounds.playTick).toHaveBeenCalledTimes(1);
    frame(2800);
    expect(sounds.playTick).toHaveBeenCalledTimes(1);

    // A frame later in the same slice: no tick.
    frame(2801);
    expect(sounds.playTick).toHaveBeenCalledTimes(1);
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();

    frame(9999);
    expect(frames).toHaveLength(0);
    expect(rotor(container)).toBe(`rotate(${pick.degrees % 360} 170 170)`);
    // Every number is turned back by the wheel's angle about its own centre, so it reads upright.
    labels(container).forEach((t) =>
      expect(t.getAttribute('transform')).toBe(`rotate(${-(pick.degrees % 360)} ${t.dataset.cx} ${t.dataset.cy})`),
    );
    expect(screen.getByRole('status')).toHaveTextContent(`Player ${pick.index + 1} goes first`);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeEnabled();
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('does not tick when sound is off', () => {
    render(<WheelPanel players={4} teams={0} sound={false} random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    frame(2800);
    frame(9999);
    expect(sounds.playTick).not.toHaveBeenCalled();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('starts a second spin from where the first stopped, and clears the last winner', () => {
    const { container } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    frame(9999);
    const stopped = rotor(container);
    expect(stopped).not.toBe('rotate(0 170 170)');
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByRole('button', { name: 'Spinning…' })).toBeDisabled();
    expect(slices(container).some((p) => p.getAttribute('class')!.includes('/35'))).toBe(false);
    frame(0);
    expect(rotor(container)).toBe(stopped);
  });

  it('starts a second spin without a tick, and eases it from where the first stopped', () => {
    const pick = spin(4, random);
    const { container } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    frame(9999);
    const rest = pick.degrees % 360;
    expect(rest).not.toBe(0);
    sounds.playTick.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    // Still in the slice it rests in: nothing crossed, so no tick.
    frame(0);
    expect(sounds.playTick).not.toHaveBeenCalled();
    // 31/32 of the way from where it rests to where it lands.
    frame(2800);
    expect(rotor(container)).toBe(`rotate(${rest + (pick.degrees - rest) * (31 / 32)} 170 170)`);
  });

  it('shows the confetti only once a winner is picked, at the wheel under the pointer', () => {
    const burst = (c: HTMLElement) => c.querySelector<HTMLElement>('.pointer-events-none.absolute.size-0');
    const { container } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    expect(burst(container)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(burst(container)).toBeNull();
    frame(9999);
    expect(burst(container)).not.toBeNull();
    expect(burst(container)!.style.left).toBe('50%');
    expect(burst(container)!.style.top).toBe('24%');
    // A new spin clears the last winner, and its confetti with it.
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(burst(container)).toBeNull();
  });

  it('can be taken away with a frame still pending without turning a wheel that is gone', () => {
    const { unmount } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    const pending = frames.shift()!;
    unmount();
    expect(() => pending(1000 + 2100)).not.toThrow();
  });

  it('stops asking for frames when it is taken away mid-spin', () => {
    const { unmount } = render(<WheelPanel players={4} teams={0} sound random={random} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(cancelled).toEqual([]);
    unmount();
    expect(cancelled).toEqual([1]);
  });
});
