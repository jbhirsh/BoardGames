import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WheelPanel from '../components/firstPlayer/WheelPanel';
import { playFanfare, unlockSound } from '../client/tableSound';
import { fakeSpinClock, run, skipFrames, slowFrames } from './helpers/spinClock';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// WheelPanel: a line to each player or team, the result, the Spin button and the timer's link.
// The wheel's own spin is Wheel.test.tsx's.

vi.mock('../client/tableSound', () => ({ playFanfare: vi.fn(), playClack: vi.fn(), unlockSound: vi.fn(() => true) }));

/** Each place on the drum: its mark, the mark's colours, and its name. */
const faces = (c: HTMLElement) =>
  [...c.querySelectorAll('.backface-hidden')]
    .map((face) => ({
      mark: face.querySelector('b')!.textContent,
      tone: face.querySelector('b')!.className,
      name: face.querySelector('span')!.textContent,
    }))
    .filter((face) => face.name);

/** The line in front of the pointers: the face turned neither way. */
const inFront = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>('.backface-hidden')]
    .find((face) => Math.abs(Number(/rotateX\((.+?)deg/.exec(face.style.transform)![1])) < 10)!
    .querySelector('span')!.textContent;

const button = () => screen.getByRole('button');
const status = () => screen.getByRole('status');
const burst = (c: HTMLElement) => c.querySelector<HTMLElement>('.pointer-events-none.absolute.size-0');

beforeEach(() => {
  fakeSpinClock();
  run(5000);
  // The wheel's own time: the shortest, 8 seconds.
  vi.spyOn(Math, 'random').mockReturnValue(0);
  stubMatchMedia(() => false);
  skipFrames();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('the lines on the wheel', () => {
  it('has a line to each player, numbered, by name or seat, in the six colours in turn', () => {
    const { container } = render(<WheelPanel players={7} teams={0} sound random={() => 0} names={['Ada']} />);
    const lines = faces(container);
    expect(new Set(lines.map((l) => `${l.mark} ${l.name}`))).toEqual(
      new Set(['1 Ada', '2 Player 2', '3 Player 3', '4 Player 4', '5 Player 5', '6 Player 6', '7 Player 7']),
    );
    for (const { mark, tone } of lines) {
      const colour = ((Number(mark) - 1) % 6) + 1;
      expect(tone).toContain(`bg-team-${colour}`);
      expect(tone).toContain(colour === 1 ? 'text-team-1-ink' : 'text-black');
    }
    expect(status()).toBeEmptyDOMElement();
  });

  it('has a line to each team in a team game, lettered, by its name', () => {
    const { container } = render(
      <WheelPanel players={3} teams={3} sound random={() => 0} teamNames={['', 'Owls', '']} />,
    );
    expect(new Set(faces(container).map((l) => `${l.mark} ${l.name}`))).toEqual(
      new Set(['A Team A', 'B Owls', 'C Team C']),
    );
  });
});

describe('a spin', () => {
  it('lands the drawn player in front, says so, chimes once and remembers', () => {
    const onPicked = vi.fn();
    const { container } = render(<WheelPanel players={5} teams={0} sound random={() => 0.6} onPicked={onPicked} />);
    fireEvent.click(button());
    expect(unlockSound).toHaveBeenCalledOnce();
    expect(button()).toHaveTextContent('Stop');
    expect(onPicked).not.toHaveBeenCalled();
    expect(burst(container)).toBeNull();
    run(8000);
    expect(status()).toHaveTextContent('Player 4 goes first');
    expect(inFront(container)).toBe('Player 4');
    expect(button()).toHaveTextContent('Spin');
    expect(onPicked).toHaveBeenCalledOnce();
    expect(playFanfare).toHaveBeenCalledOnce();
    expect(burst(container)!.style.left).toBe('50%');
    expect(burst(container)!.style.top).toBe('50%');
  });

  it('clears the last winner as the next spin starts', () => {
    const { container } = render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    fireEvent.click(button());
    run(8000);
    fireEvent.click(button());
    expect(status()).toBeEmptyDOMElement();
    expect(burst(container)).toBeNull();
  });

  it('stops early at Stop, which waits out the roll', () => {
    slowFrames();
    render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    fireEvent.click(button());
    run(1000);
    fireEvent.click(button());
    expect(button()).toHaveTextContent('Stopping…');
    expect(button()).toBeDisabled();
    run(5000);
    expect(status()).toHaveTextContent('Player 3 goes first');
    expect(button()).toHaveTextContent('Spin');
    expect(button()).toBeEnabled();
  });

  it('keeps going, and says the new name, when a name is typed mid-spin', () => {
    const { container, rerender } = render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    fireEvent.click(button());
    rerender(<WheelPanel players={4} teams={0} sound random={() => 0.6} names={['', '', 'Grace']} />);
    expect(button()).toHaveTextContent('Stop');
    run(8000);
    expect(status()).toHaveTextContent('Grace goes first');
    expect(inFront(container)).toBe('Grace');
  });

  it('keeps the winner in front when a name is typed after it lands', () => {
    const { container, rerender } = render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    fireEvent.click(button());
    run(8000);
    rerender(<WheelPanel players={4} teams={0} sound random={() => 0.6} names={['', '', 'Grace']} />);
    expect(inFront(container)).toBe('Grace');
    expect(status()).toHaveTextContent('Grace goes first');
  });

  it('names the winning team by its own name', () => {
    render(<WheelPanel players={4} teams={4} sound random={() => 0.3} teamNames={['', 'Owls', '', '']} />);
    fireEvent.click(button());
    run(8000);
    expect(status()).toHaveTextContent('Owls goes first');
  });

  it('is silent with sound off', () => {
    render(<WheelPanel players={4} teams={0} sound={false} random={() => 0.6} />);
    fireEvent.click(button());
    run(8000);
    expect(unlockSound).not.toHaveBeenCalled();
    expect(playFanfare).not.toHaveBeenCalled();
  });

  it('goes straight to the winner with less motion asked for', () => {
    stubMatchMedia((q) => q.includes('reduced-motion'));
    render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    fireEvent.click(button());
    run(0);
    expect(status()).toHaveTextContent('Player 3 goes first');
  });
});

describe('the Start the timer link', () => {
  const isMain = (b: HTMLElement) => b.classList.contains('bg-blue-fill') && !b.classList.contains('bg-surface');
  const isQuiet = (b: HTMLElement) => b.classList.contains('bg-surface') && !b.classList.contains('bg-blue-fill');
  const show = (timerHref?: string) =>
    render(
      <MemoryRouter>
        <WheelPanel players={4} teams={0} sound={false} random={() => 0.6} timerHref={timerHref} />
      </MemoryRouter>,
    );

  it('comes only after a pick, beside a quiet Spin again, going to the timer', () => {
    show('/timer/mysterium');
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    // Before a pick Spin is the full-size button; the pair after it is compact.
    expect(isMain(button())).toBe(true);
    expect(button()).toHaveClass('h-16', 'w-full');
    fireEvent.click(button());
    run(8000);
    expect(screen.getByRole('link', { name: /Start the timer/ })).toHaveAttribute('href', '/timer/mysterium');
    expect(button()).toHaveTextContent('Spin again');
    expect(isQuiet(button())).toBe(true);
    expect(button()).toHaveClass('h-8');
  });

  it('is not offered for a game with no timer, which keeps its main Spin', () => {
    show();
    fireEvent.click(button());
    run(8000);
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    expect(button()).toHaveTextContent('Spin');
    expect(button()).not.toHaveTextContent('again');
    expect(isMain(button())).toBe(true);
  });
});

describe('the result line', () => {
  it('is on screen before any spin, with its height, so a winner pushes nothing down', () => {
    render(<WheelPanel players={4} teams={0} sound random={() => 0.6} />);
    expect(status()).toBeEmptyDOMElement();
    expect(status()).toHaveClass('h-6');
  });
});
