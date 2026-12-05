import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import CardsPanel from '../components/firstPlayer/CardsPanel';
import PotatoPanel from '../components/firstPlayer/PotatoPanel';
import FingersPanel from '../components/firstPlayer/FingersPanel';
import FirstPlayerPage from '../components/FirstPlayerPage';
import Dropdown from '../components/Dropdown';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The picker's cards, hot potato and fingers, the dropdown they share, and
// the page around them (the wheel is in WheelPanel.test.tsx).
// Sounds are spies, time is the fake clock's, and chance is the test's.

const sounds = vi.hoisted(() => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  playPotatoBeat: vi.fn(),
  playPotatoEnd: vi.fn(),
  playPop: vi.fn(),
  playEnd: vi.fn(),
  unlockSound: vi.fn(() => true),
}));
vi.mock('../client/tableSound', () => sounds);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('the Start the timer link', () => {
  const dealt = (timerHref?: string) =>
    render(
      <MemoryRouter>
        <CardsPanel players={4} teams={0} sound={false} random={() => 0.55} timerHref={timerHref} />
      </MemoryRouter>,
    );

  it('shows after a pick, beside Pick again, and goes to the timer', () => {
    dealt('/timer/mysterium');
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Card 3, face down' }));
    expect(screen.getByRole('link', { name: /Start the timer/ })).toHaveAttribute('href', '/timer/mysterium');
    expect(screen.getByRole('button', { name: 'Pick again' })).toBeInTheDocument();
  });

  it('is not offered for a game with no timer', () => {
    dealt();
    fireEvent.click(screen.getByRole('button', { name: 'Card 3, face down' }));
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick again' })).toBeInTheDocument();
  });
});

describe('cards', () => {
  // 4 players, random 0.55: the 3rd card (index 2) is the 1st.
  const deal = (sound = true, players = 4) =>
    render(<CardsPanel players={players} teams={0} sound={sound} random={() => 0.55} />);
  const card = (name: string) => screen.getByRole('button', { name });

  it('sounds a pop for each pass-it-on card and the chime for the 1st, after unlocking', () => {
    deal();
    fireEvent.click(card('Card 1, face down'));
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(sounds.playPop).toHaveBeenCalledTimes(1);
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    fireEvent.click(card('Card 3, face down'));
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(sounds.playPop).toHaveBeenCalledTimes(1);
  });

  it('is silent when sound is off', () => {
    deal(false);
    fireEvent.click(card('Card 1, face down'));
    fireEvent.click(card('Card 3, face down'));
    fireEvent.click(card('Pick again'));
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playPop).not.toHaveBeenCalled();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('turns a card once: tapping it again, or any card after the 1st, changes nothing', () => {
    deal();
    fireEvent.click(card('Card 1, face down'));
    fireEvent.click(card('Card: Pass it on'));
    expect(screen.getByRole('status')).toHaveTextContent('Player 2, pick a card');
    expect(sounds.playPop).toHaveBeenCalledTimes(1);
    fireEvent.click(card('Card 3, face down'));
    fireEvent.click(card('Card: 1st'));
    fireEvent.click(card('Card: Pass it on'));
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 goes first');
    expect(sounds.playPop).toHaveBeenCalledTimes(1);
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('colours the faces: grey down, red passed, gold for the 1st', () => {
    deal();
    fireEvent.click(card('Card 1, face down'));
    expect(card('Card: Pass it on')).toHaveClass('bg-danger-fill');
    expect(card('Card 2, face down')).toHaveClass('bg-bg2');
    expect(card('Card 2, face down')).not.toHaveClass('bg-danger-fill');
    fireEvent.click(card('Card 3, face down'));
    expect(card('Card: 1st')).toHaveClass('bg-team-3');
    expect(card('Card: 1st')).not.toHaveClass('bg-danger-fill');
    expect(card('Card: 1st')).toHaveTextContent('1st');
  });

  it('lays the cards two to a row, as many rows as it takes', () => {
    const { container, unmount } = deal(true, 4);
    expect(container.querySelector<HTMLElement>('.grid')!.style.gridTemplateRows).toBe('repeat(2, minmax(0px, 1fr))');
    unmount();
    const five = deal(true, 5);
    expect(five.container.querySelector<HTMLElement>('.grid')!.style.gridTemplateRows).toBe(
      'repeat(3, minmax(0px, 1fr))',
    );
  });

  it('shuffles with a sound unlock, and starts the count of players over', () => {
    deal();
    fireEvent.click(card('Card 1, face down'));
    vi.clearAllMocks();
    fireEvent.click(card('Shuffle'));
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1, pick a card');
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(4);
  });
});

describe('hot potato', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  // random 0: the shortest, 10 seconds.
  const potato = (sound = true) => render(<PotatoPanel players={4} teams={0} sound={sound} random={() => 0} />);
  const start = () => fireEvent.click(screen.getByRole('button', { name: 'Start' }));

  it('waits to be started, beats as it starts, and shows nothing of its length', () => {
    potato();
    expect(screen.getByRole('status')).toHaveTextContent('Ready when you are');
    expect(screen.getByText('Pass it on')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
    start();
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Timer is running…');
    expect(screen.getByText('Whoever holds the phone when it ends goes first.')).toBeInTheDocument();
  });

  it('beats every 0.44 seconds at first, quickens over 8 seconds to 0.15 and holds it, then ends on a buzz and a ping', () => {
    act(() => vi.advanceTimersByTime(1000));
    const times: number[] = [];
    sounds.playPotatoBeat.mockImplementation(() => void times.push(performance.now()));
    potato();
    start();
    act(() => vi.advanceTimersByTime(9_900));
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    expect(times[1]! - times[0]!).toBe(440);
    // Past the 8 seconds the beat holds one pace to the end, saying nothing of it.
    expect(times.at(-1)! - times.at(-2)!).toBe(150);
    expect(times.at(-2)! - times.at(-3)!).toBe(150);
    act(() => vi.advanceTimersByTime(300));
    expect(sounds.playPotatoEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Time’s up');
    expect(screen.getByText('Boom!')).toBeInTheDocument();
    expect(screen.getByText('Whoever is holding the phone goes first.')).toBeInTheDocument();
    const again = screen.getByRole('button', { name: 'Play again' });
    expect(again).toBeEnabled();
    const beats = sounds.playPotatoBeat.mock.calls.length;
    act(() => vi.advanceTimersByTime(2_000));
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(beats);
  });

  it('shows its disc as ready, beating, then ended: only the beating one pulses, only the others carry a halo', () => {
    potato();
    const disc = () => screen.getByText(/^(Pass it on|Boom!)$/);
    expect(disc()).toHaveClass('bg-blue-fill', 'shadow-blue-fill/25');
    expect(disc()).not.toHaveClass('animate-potato-ring', 'bg-danger-fill');
    start();
    expect(disc()).toHaveClass('bg-blue-fill', 'animate-potato-ring');
    expect(disc()).not.toHaveClass('shadow-blue-fill/25', 'shadow-danger-fill/25', 'bg-danger-fill');
    act(() => vi.advanceTimersByTime(10_100));
    expect(disc()).toHaveClass('bg-danger-fill', 'shadow-danger-fill/25');
    expect(disc()).not.toHaveClass('animate-potato-ring', 'bg-blue-fill', 'shadow-blue-fill/25');
  });

  it('stays quiet with sound off, but still ends', () => {
    potato(false);
    start();
    act(() => vi.advanceTimersByTime(11_000));
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playPotatoBeat).not.toHaveBeenCalled();
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    expect(screen.getByText('Boom!')).toBeInTheDocument();
  });

  it('stops beating when it is taken away mid-game', () => {
    const { unmount } = potato();
    start();
    unmount();
    act(() => vi.advanceTimersByTime(11_000));
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(1);
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
  });
});

describe('fingers', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Reduced motion: the pick lands as soon as the hold ends. The highlight's own test turns it off.
    stubMatchMedia((q) => q.includes('reduced-motion'));
  });
  afterEach(() => vi.unstubAllGlobals());

  function pointer(target: Element, type: string, id: number, x = 10, y = 10) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: id });
    fireEvent(target, event);
  }
  const area = () => screen.getByRole('group', { name: 'Touch area' });
  const fingersOf = () => Array.from(area().children).filter((el) => !el.hasAttribute('aria-hidden')) as HTMLElement[];
  const status = () => screen.getByRole('status');
  const panel = (teams = 0, sound = true, random = () => 0.7, players = 2) => {
    const view = render(<FingersPanel players={players} teams={teams} sound={sound} random={random} />);
    // A touch area whose top left is at (5, 7) on the page.
    vi.spyOn(area(), 'getBoundingClientRect').mockReturnValue({ left: 5, top: 7, width: 400, height: 500 } as DOMRect);
    return view;
  };
  const twoDown = () => {
    pointer(area(), 'pointerdown', 1, 55, 57);
    pointer(area(), 'pointerdown', 2, 105, 207);
  };

  it('keeps a finger inside the pad even when it lands at an edge', () => {
    panel();
    pointer(area(), 'pointerdown', 1, 5, 7);
    pointer(area(), 'pointerdown', 2, 700, 900);
    const [a, b] = fingersOf();
    expect([a!.style.left, a!.style.top]).toEqual(['40px', '40px']);
    expect([b!.style.left, b!.style.top]).toEqual(['360px', '460px']);
  });

  it('places each finger where it touched, relative to the area, coloured by its turn', () => {
    panel();
    twoDown();
    const [a, b] = fingersOf();
    expect([a!.style.left, a!.style.top]).toEqual(['50px', '50px']);
    expect([b!.style.left, b!.style.top]).toEqual(['100px', '200px']);
    expect(a).toHaveClass('bg-team-1');
    expect(b).toHaveClass('bg-team-2');
    expect(a).not.toHaveClass('opacity-30');
    expect(a).toBeEmptyDOMElement();
  });

  it('follows a finger that moves, and ignores one that never touched down', () => {
    panel();
    twoDown();
    pointer(area(), 'pointermove', 1, 65, 77);
    pointer(area(), 'pointermove', 9, 300, 300);
    const [a, b] = fingersOf();
    expect([a!.style.left, a!.style.top]).toEqual(['60px', '70px']);
    expect([b!.style.left, b!.style.top]).toEqual(['100px', '200px']);
    expect(fingersOf()).toHaveLength(2);
  });

  it('counts a finger once however often it reports down', () => {
    panel();
    pointer(area(), 'pointerdown', 1);
    pointer(area(), 'pointerdown', 1);
    expect(fingersOf()).toHaveLength(1);
    expect(status()).toHaveTextContent('Waiting for 1 more');
  });

  it('captures the pointer, and still takes a finger whose capture fails', () => {
    panel();
    const capture = vi.fn();
    Object.defineProperty(area(), 'setPointerCapture', { value: capture });
    pointer(area(), 'pointerdown', 1);
    expect(capture).toHaveBeenCalledWith(1);
    capture.mockImplementation(() => {
      throw new DOMException('gone', 'NotFoundError');
    });
    pointer(area(), 'pointerdown', 2);
    expect(fingersOf()).toHaveLength(2);
  });

  it('pops for each finger after unlocking sound, and is silent with sound off', () => {
    const { unmount } = panel();
    twoDown();
    expect(sounds.unlockSound).toHaveBeenCalledTimes(2);
    expect(sounds.playPop).toHaveBeenCalledTimes(2);
    unmount();
    vi.clearAllMocks();
    panel(0, false);
    twoDown();
    act(() => vi.advanceTimersByTime(3_100));
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playPop).not.toHaveBeenCalled();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('starts the hold over when a finger lifts and waits again for the missing one', () => {
    panel();
    twoDown();
    act(() => vi.advanceTimersByTime(2_000));
    pointer(area(), 'pointerup', 2);
    expect(fingersOf()).toHaveLength(1);
    expect(status()).toHaveTextContent('Waiting for 1 more');
    act(() => vi.advanceTimersByTime(5_000));
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    pointer(area(), 'pointercancel', 3);
    pointer(area(), 'pointerdown', 3, 50, 50);
    expect(status()).toHaveTextContent('Hold still…');
    act(() => vi.advanceTimersByTime(2_900));
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('waits for every player: two of four fingers pick nothing, however long they hold', () => {
    panel(0, true, () => 0.7, 4);
    twoDown();
    expect(status()).toHaveTextContent('Waiting for 2 more');
    act(() => vi.advanceTimersByTime(9_000));
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    pointer(area(), 'pointerdown', 3, 150, 250);
    pointer(area(), 'pointerdown', 4, 200, 300);
    expect(status()).toHaveTextContent('Hold still…');
    act(() => vi.advanceTimersByTime(3_100));
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    pointer(area(), 'pointerdown', 5, 250, 350);
    expect(fingersOf()).toHaveLength(4);
  });

  it('runs a highlight round the fingers with a tick each, slowing, then lands on the pick with confetti', () => {
    stubMatchMedia(false);
    const { container } = panel();
    twoDown();
    expect(container.querySelector('.animate-confetti')).toBeNull();
    act(() => vi.advanceTimersByTime(3_050));
    expect(status()).toHaveTextContent('Picking…');
    expect(sounds.playTick).toHaveBeenCalledTimes(1);
    // The highlight ring is on one finger at a time.
    const ringed = () => fingersOf().filter((f) => f.className.includes('shadow-[0_0_0_6px'));
    expect(ringed()).toHaveLength(1);
    // A finger touching down or lifting during the run changes nothing.
    pointer(area(), 'pointerdown', 7);
    pointer(area(), 'pointerup', 1);
    expect(fingersOf()).toHaveLength(2);
    act(() => vi.advanceTimersByTime(300));
    expect(sounds.playTick.mock.calls.length).toBeGreaterThan(1);
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5_000));
    expect(status()).toHaveTextContent('Finger 2 goes first');
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(ringed()).toHaveLength(1);
    expect(container.querySelector('.animate-confetti')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(container.querySelector('.animate-confetti')).toBeNull();
  });

  it('lets a finger that was never down lift without disturbing the hold', () => {
    panel();
    twoDown();
    act(() => vi.advanceTimersByTime(2_000));
    pointer(area(), 'pointerup', 9);
    act(() => vi.advanceTimersByTime(1_100));
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(fingersOf()).toHaveLength(2);
  });

  it('treats a cancelled touch as a lifted one', () => {
    panel();
    twoDown();
    pointer(area(), 'pointercancel', 1);
    expect(fingersOf()).toHaveLength(1);
  });

  it('marks the one picked and dims the rest, with 1st on the winner', () => {
    panel();
    twoDown();
    act(() => vi.advanceTimersByTime(3_100));
    expect(status()).toHaveTextContent('Finger 2 goes first');
    const [a, b] = fingersOf();
    expect(a).toHaveClass('opacity-30');
    expect(a).toBeEmptyDOMElement();
    expect(b).not.toHaveClass('opacity-30');
    expect(b).toHaveTextContent('1st');
    expect(b!.className).toContain('shadow-[0_0_0_6px');
    expect(a!.className).not.toContain('shadow-[0_0_0_6px');
  });

  it('deals the fingers into teams in a team game and names the winner’s', () => {
    panel(2, true, () => 0);
    twoDown();
    act(() => vi.advanceTimersByTime(3_100));
    expect(status()).toHaveTextContent(/^Finger 1 \(Team [AB]\) goes first$/);
    const letters = fingersOf().map((f) => f.textContent);
    expect(letters.sort()).toEqual(['A', 'B']);
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('colours each finger by its turn in a team game too until the pick, and in a game of individuals after it', () => {
    panel(2, true, () => 0);
    twoDown();
    // Before the pick every finger is still on team 0, yet the colour and ink follow the turn.
    let [a, b] = fingersOf();
    expect(a).toHaveClass('bg-team-1', 'text-team-1-ink');
    expect(b).toHaveClass('bg-team-2', 'text-black');
    expect(b).not.toHaveClass('bg-team-1', 'text-team-1-ink');
    cleanup();
    panel();
    twoDown();
    act(() => vi.advanceTimersByTime(3_100));
    [a, b] = fingersOf();
    expect(a).toHaveClass('bg-team-1', 'text-team-1-ink');
    expect(b).toHaveClass('bg-team-2', 'text-black');
    expect(b).not.toHaveClass('bg-team-1', 'text-team-1-ink');
  });

  it('recolours the fingers by team once a team game picks, whichever finger is on which team', () => {
    // Random 0 deals finger 1 to team B and finger 2 to team A.
    panel(2, true, () => 0);
    twoDown();
    act(() => vi.advanceTimersByTime(3_100));
    const [first, second] = fingersOf();
    expect(first).toHaveTextContent('B');
    expect(first).toHaveClass('bg-team-2', 'text-black');
    expect(first).not.toHaveClass('bg-team-1', 'text-team-1-ink');
    expect(second).toHaveTextContent('A');
    expect(second).toHaveClass('bg-team-1', 'text-team-1-ink');
    expect(second).not.toHaveClass('bg-team-2', 'text-black');
  });

  it('Pick again clears the fingers and the hold under way', () => {
    panel();
    twoDown();
    act(() => vi.advanceTimersByTime(2_000));
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(fingersOf()).toHaveLength(0);
    expect(status()).toHaveTextContent('Put a finger down');
    act(() => vi.advanceTimersByTime(5_000));
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent('Put a finger down');
  });

  it('stops the hold when it is taken away', () => {
    const { unmount } = panel();
    twoDown();
    unmount();
    act(() => vi.advanceTimersByTime(5_000));
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });
});

describe('the dropdown', () => {
  function menu(props: { align?: 'left' | 'right' } = {}) {
    return render(
      <div>
        <button type="button">elsewhere</button>
        <Dropdown label="Way" trigger="Wheel" width="w-40" {...props}>
          {(close) => (
            <button type="button" onClick={close}>
              Row
            </button>
          )}
        </Dropdown>
      </div>,
    );
  }
  const trigger = () => screen.getByRole('button', { name: 'Way' });
  const pointerDown = (target: Element | Document) =>
    fireEvent(target, new MouseEvent('pointerdown', { bubbles: true }));

  it('opens and closes from its button, naming its menu only while open', () => {
    menu();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).not.toHaveAttribute('aria-controls');
    expect(trigger()).not.toHaveFocus();
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    const id = trigger().getAttribute('aria-controls')!;
    expect(document.getElementById(id)).toContainElement(screen.getByRole('button', { name: 'Row' }));
    fireEvent.click(trigger());
    expect(screen.queryByRole('button', { name: 'Row' })).not.toBeInTheDocument();
  });

  it('hangs from the edge it is told, at the width it is told', () => {
    const left = menu();
    fireEvent.click(trigger());
    const row = screen.getByRole('button', { name: 'Row' }).parentElement!;
    expect(row).toHaveClass('left-0', 'w-40');
    expect(row).not.toHaveClass('right-0');
    left.unmount();
    menu({ align: 'right' });
    fireEvent.click(trigger());
    const right = screen.getByRole('button', { name: 'Row' }).parentElement!;
    expect(right).toHaveClass('right-0');
    expect(right).not.toHaveClass('left-0');
  });

  it('closes on Escape and gives focus back to its button, but not on another key', () => {
    menu();
    fireEvent.click(trigger());
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'Row' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Row' })).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('closes when a row closes it, focus back on the button', () => {
    menu();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('button', { name: 'Row' }));
    expect(screen.queryByRole('button', { name: 'Row' })).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('closes on a press outside, leaving focus where it went, and ignores a press inside', () => {
    menu();
    fireEvent.click(trigger());
    pointerDown(screen.getByRole('button', { name: 'Row' }));
    pointerDown(trigger());
    expect(screen.getByRole('button', { name: 'Row' })).toBeInTheDocument();
    const other = screen.getByRole('button', { name: 'elsewhere' });
    other.focus();
    pointerDown(other);
    expect(screen.queryByRole('button', { name: 'Row' })).not.toBeInTheDocument();
    expect(other).toHaveFocus();
  });

  it('listens to the document only while open, and lets go on closing and on leaving', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const view = menu();
    const seen = (spy: typeof add, type: string) => spy.mock.calls.filter(([t]) => t === type).length;
    expect(seen(add, 'pointerdown')).toBe(0);
    fireEvent.click(trigger());
    expect(seen(add, 'pointerdown')).toBe(1);
    expect(seen(add, 'keydown')).toBe(1);
    fireEvent.click(trigger());
    expect(seen(remove, 'pointerdown')).toBe(1);
    expect(seen(remove, 'keydown')).toBe(1);
    fireEvent.click(trigger());
    view.unmount();
    expect(seen(remove, 'pointerdown')).toBe(2);
  });
});

describe('the Who goes first page', () => {
  const wakeRequest = vi.fn(() =>
    Promise.resolve({ released: false, release: () => Promise.resolve(), addEventListener: () => {} }),
  );
  beforeEach(() => {
    wakeRequest.mockClear();
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: wakeRequest } });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('innerHeight', 900);
  });
  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  });

  it('names itself, keeps the screen awake and fills the screen down to the bottom', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/first']}>
        <Routes>
          <Route path="/first" element={<FirstPlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
    expect(screen.getByText('Pick who starts, for any game')).toBeInTheDocument();
    expect(wakeRequest).toHaveBeenCalledWith('screen');
    expect(container.querySelector('.rules-box-art')).toBeNull();
    // The window's 900px less the 46px at the bottom, from the top of a page that jsdom lays out at 0.
    expect(container.querySelector<HTMLElement>('.flex-col')!.style.height).toBe('854px');
  });
});
