import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import CardsPanel from '../components/firstPlayer/CardsPanel';
import PotatoPanel from '../components/firstPlayer/PotatoPanel';
import FingersPanel from '../components/firstPlayer/FingersPanel';
import { CollectionFixture } from './helpers/GamesFixture';
import FirstPlayerPage from '../components/FirstPlayerPage';
import type { GameCards } from '../data/gameCards';
import Dropdown from '../components/Dropdown';
import ScorePadFrame from '../components/ScorePadFrame';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// Picker cards, hot potato, fingers, dropdown and page (wheel:
// WheelPanel.test.tsx). Sounds are spies; time and chance faked.

const sounds = vi.hoisted(() => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  playPotatoBeat: vi.fn<(n: number, gapMs: number) => void>(),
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

  it('says once that the pick landed, when the 1st turns up', () => {
    const onPicked = vi.fn();
    render(<CardsPanel players={4} teams={0} sound={false} random={() => 0.55} onPicked={onPicked} />);
    fireEvent.click(card('Card 1, face down'));
    expect(onPicked).not.toHaveBeenCalled();
    fireEvent.click(card('Card 3, face down'));
    fireEvent.click(card('Card: Pass it on'));
    expect(onPicked).toHaveBeenCalledOnce();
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

describe('cards: the deal and the burst', () => {
  const burst = (c: HTMLElement) => c.querySelector<HTMLElement>('.pointer-events-none.absolute.size-0');
  const deal = (players: number, random: () => number) =>
    render(<CardsPanel players={players} teams={0} sound={false} random={random} />);

  it('deals again on Shuffle, so the 1st can be a different card', () => {
    let chance = 0.55;
    deal(4, () => chance);
    chance = 0.1;
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    expect(screen.getByRole('button', { name: 'Card: 1st' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 goes first');
  });

  it('keeps its deal until Shuffle: the order of picking changes nothing', () => {
    let chance = 0.55;
    deal(4, () => chance);
    chance = 0.1;
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    expect(screen.getByRole('button', { name: 'Card: Pass it on' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Player 2, pick a card');
  });

  it.each([
    // players, chance, 1st card, where the burst goes
    [4, 0.1, 0, '25%', '25%'],
    [4, 0.3, 1, '75%', '25%'],
    [4, 0.55, 2, '25%', '75%'],
    [4, 0.8, 3, '75%', '75%'],
    [6, 0.2, 1, '75%', '16.6667%'],
    [5, 0.9, 4, '25%', '83.3333%'],
    [6, 0.6, 3, '75%', '50%'],
  ])('bursts over the 1st card dealt among %i (chance %f, card %i) at %s, %s', (players, chance, first, x, y) => {
    const { container } = deal(players, () => chance);
    expect(burst(container)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Card ${first + 1}, face down` }));
    expect(burst(container)!.style.left).toBe(x);
    expect(burst(container)!.style.top).toBe(y);
  });

  it('shows no burst while the 1st is still hidden, and none after Pick again', () => {
    const { container } = deal(4, () => 0.55);
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    expect(burst(container)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Card 3, face down' }));
    expect(burst(container)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(burst(container)).toBeNull();
  });

  it('turns off the face-down cards once the 1st is found, and only those', () => {
    deal(4, () => 0.55);
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    for (const name of ['Card 2, face down', 'Card 3, face down', 'Card 4, face down'])
      expect(screen.getByRole('button', { name })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Card 3, face down' }));
    expect(screen.getByRole('button', { name: 'Card 2, face down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Card 4, face down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Card: Pass it on' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Card: 1st' })).toBeEnabled();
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
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
    start();
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'The potato is baking…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Timer is running…');
    expect(screen.getByText('Whoever holds the phone when it ends goes first.')).toBeInTheDocument();
  });

  it('beats every 0.44 seconds at first, quickens over 8 seconds to 0.15 and holds it, then ends on a buzz and a ping', () => {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const times: number[] = [];
    sounds.playPotatoBeat.mockImplementation(() => void times.push(performance.now()));
    potato();
    start();
    act(() => {
      vi.advanceTimersByTime(9_900);
    });
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    expect(times[1] - times[0]).toBe(440);
    // Past the 8 seconds the beat holds one pace to the end, saying nothing of it.
    expect(times.at(-1)! - times.at(-2)!).toBe(150);
    expect(times.at(-2)! - times.at(-3)!).toBe(150);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(sounds.playPotatoEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Time’s up');
    expect(screen.getByText('Boom!')).toBeInTheDocument();
    expect(screen.getByText('Whoever is holding the phone goes first.')).toBeInTheDocument();
    const again = screen.getByRole('button', { name: 'Play again' });
    expect(again).toBeEnabled();
    const beats = sounds.playPotatoBeat.mock.calls.length;
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(beats);
  });

  it('shows its disc as ready, beating, then ended: only the beating one pulses, only the others carry a halo', () => {
    potato();
    const disc = () => screen.getByText(/^(Start|The potato is baking…|Boom!)$/);
    expect(disc()).toHaveClass('bg-blue-fill', 'shadow-blue-fill/25');
    expect(disc()).not.toHaveClass('animate-potato-ring', 'bg-danger-fill');
    start();
    expect(disc()).toHaveClass('bg-blue-fill', 'animate-potato-ring');
    expect(disc()).not.toHaveClass('shadow-blue-fill/25', 'shadow-danger-fill/25', 'bg-danger-fill');
    act(() => {
      vi.advanceTimersByTime(10_100);
    });
    expect(disc()).toHaveClass('bg-danger-fill', 'shadow-danger-fill/25');
    expect(disc()).not.toHaveClass('animate-potato-ring', 'bg-blue-fill', 'shadow-blue-fill/25');
  });

  it('stays quiet with sound off, but still ends', () => {
    potato(false);
    start();
    act(() => {
      vi.advanceTimersByTime(11_000);
    });
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playPotatoBeat).not.toHaveBeenCalled();
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    expect(screen.getByText('Boom!')).toBeInTheDocument();
  });

  it('says the pick landed when the potato ends, and not before', () => {
    const onPicked = vi.fn();
    render(<PotatoPanel players={4} teams={0} sound={false} random={() => 0} onPicked={onPicked} />);
    start();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(onPicked).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(onPicked).toHaveBeenCalledOnce();
  });

  it('stops beating when it is taken away mid-game', () => {
    const { unmount } = potato();
    start();
    unmount();
    act(() => {
      vi.advanceTimersByTime(11_000);
    });
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(1);
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
  });

  it('ends the moment its time is up, not a beat later, on the last beat it was due', () => {
    potato();
    start();
    act(() => {
      vi.advanceTimersByTime(9_999);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Timer is running…');
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    const beats = sounds.playPotatoBeat.mock.calls.length;
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Time’s up');
    expect(sounds.playPotatoEnd).toHaveBeenCalledTimes(1);
    // The time's end itself is a buzz, not one more beat.
    expect(sounds.playPotatoBeat).toHaveBeenCalledTimes(beats);
  });

  it('counts its beats up from 0, each with the gap to the next', () => {
    potato();
    start();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    const calls = sounds.playPotatoBeat.mock.calls;
    expect(calls.length).toBeGreaterThan(4);
    calls.forEach(([n], i) => expect(n).toBe(i));
    expect(calls[0][1]).toBe(440);
    expect(calls[1][1]).toBeCloseTo(440 - (290 * 440) / 8000, 6);
  });

  it('bursts confetti from the disc once it ends, and not before', () => {
    const { container } = potato();
    const burst = () => container.querySelector<HTMLElement>('.pointer-events-none.absolute.size-0');
    expect(burst()).toBeNull();
    start();
    expect(burst()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(burst()).not.toBeNull();
    expect(burst()!.style.top).toBe('calc(50% - 40.75px)');
    expect(burst()!.style.left).toBe('50%');
  });

  it.each([
    // timer link?, quiet once ended?
    [undefined, false],
    ['/timer/mysterium', true],
  ])('with the game timer %s, plays again as %s', (timerHref, quiet) => {
    render(
      <MemoryRouter>
        <PotatoPanel players={4} teams={0} sound={false} random={() => 0} timerHref={timerHref} />
      </MemoryRouter>,
    );
    const button = (name: string) => screen.getByRole('button', { name });
    const isMain = (b: HTMLElement) => b.classList.contains('bg-blue-fill') && !b.classList.contains('bg-surface');
    const isQuiet = (b: HTMLElement) => b.classList.contains('bg-surface') && !b.classList.contains('bg-blue-fill');
    expect(isMain(button('Start'))).toBe(true);
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    start();
    expect(isMain(button('The potato is baking…'))).toBe(true);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(isQuiet(button('Play again'))).toBe(quiet);
    expect(isMain(button('Play again'))).toBe(!quiet);
    if (timerHref) expect(screen.getByRole('link', { name: /Start the timer/ })).toHaveAttribute('href', timerHref);
    else expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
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
    expect([a.style.left, a.style.top]).toEqual(['40px', '40px']);
    expect([b.style.left, b.style.top]).toEqual(['360px', '460px']);
  });

  it('places each finger where it touched, relative to the area, coloured by its turn', () => {
    panel();
    twoDown();
    const [a, b] = fingersOf();
    expect([a.style.left, a.style.top]).toEqual(['50px', '50px']);
    expect([b.style.left, b.style.top]).toEqual(['100px', '200px']);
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
    expect([a.style.left, a.style.top]).toEqual(['60px', '70px']);
    expect([b.style.left, b.style.top]).toEqual(['100px', '200px']);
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
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playPop).not.toHaveBeenCalled();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('starts the hold over when a finger lifts and waits again for the missing one', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    pointer(area(), 'pointerup', 2);
    expect(fingersOf()).toHaveLength(1);
    expect(status()).toHaveTextContent('Waiting for 1 more');
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    pointer(area(), 'pointercancel', 3);
    pointer(area(), 'pointerdown', 3, 50, 50);
    expect(status()).toHaveTextContent('Hold still…');
    act(() => {
      vi.advanceTimersByTime(2_900);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('waits for every player: two of four fingers pick nothing, however long they hold', () => {
    panel(0, true, () => 0.7, 4);
    twoDown();
    expect(status()).toHaveTextContent('Waiting for 2 more');
    act(() => {
      vi.advanceTimersByTime(9_000);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    pointer(area(), 'pointerdown', 3, 150, 250);
    pointer(area(), 'pointerdown', 4, 200, 300);
    expect(status()).toHaveTextContent('Hold still…');
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    pointer(area(), 'pointerdown', 5, 250, 350);
    expect(fingersOf()).toHaveLength(4);
  });

  it('runs a highlight round the fingers with a tick each, slowing, then lands on the pick with confetti', () => {
    stubMatchMedia(false);
    const { container } = panel();
    twoDown();
    expect(container.querySelector('.animate-confetti')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(3_050);
    });
    expect(status()).toHaveTextContent('Picking…');
    expect(sounds.playTick).toHaveBeenCalledTimes(1);
    // The highlight ring is on one finger at a time.
    const ringed = () => fingersOf().filter((f) => f.className.includes('shadow-[0_0_0_6px'));
    expect(ringed()).toHaveLength(1);
    // A finger touching down or lifting during the run changes nothing.
    pointer(area(), 'pointerdown', 7);
    pointer(area(), 'pointerup', 1);
    expect(fingersOf()).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(sounds.playTick.mock.calls.length).toBeGreaterThan(1);
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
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
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    pointer(area(), 'pointerup', 9);
    act(() => {
      vi.advanceTimersByTime(1_100);
    });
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
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(status()).toHaveTextContent('Finger 2 goes first');
    const [a, b] = fingersOf();
    expect(a).toHaveClass('opacity-30');
    expect(a).toBeEmptyDOMElement();
    expect(b).not.toHaveClass('opacity-30');
    expect(b).toHaveTextContent('1st');
    expect(b.className).toContain('shadow-[0_0_0_6px');
    expect(a.className).not.toContain('shadow-[0_0_0_6px');
  });

  it('says the pick landed once a finger is picked', () => {
    const onPicked = vi.fn();
    render(<FingersPanel players={2} teams={0} sound={false} random={() => 0.7} onPicked={onPicked} />);
    vi.spyOn(area(), 'getBoundingClientRect').mockReturnValue({ left: 5, top: 7, width: 400, height: 500 } as DOMRect);
    twoDown();
    expect(onPicked).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(onPicked).toHaveBeenCalledOnce();
  });

  it('keeps each finger its turn’s colour after the pick', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    const [a, b] = fingersOf();
    expect(a).toHaveClass('bg-team-1', 'text-team-1-ink');
    expect(b).toHaveClass('bg-team-2', 'text-black');
    expect(b).not.toHaveClass('bg-team-1', 'text-team-1-ink');
  });

  it('Pick again clears the fingers and the hold under way', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(fingersOf()).toHaveLength(0);
    expect(status()).toHaveTextContent('Put a finger down');
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent('Put a finger down');
  });

  it('stops the hold when it is taken away', () => {
    const { unmount } = panel();
    twoDown();
    unmount();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('asks everyone for a finger, saying how many, until the first touches down', () => {
    panel(0, true, () => 0.7, 3);
    expect(screen.getByText('Everyone puts a finger down at once: 3 in all.')).toBeInTheDocument();
    expect(fingersOf()).toHaveLength(0);
    pointer(area(), 'pointerdown', 1);
    expect(screen.queryByText(/Everyone puts a finger down/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(screen.getByText('Everyone puts a finger down at once: 3 in all.')).toBeInTheDocument();
  });

  it('refuses a finger beyond the players while the full count holds still', () => {
    panel();
    twoDown();
    pointer(area(), 'pointerdown', 3, 150, 250);
    expect(fingersOf()).toHaveLength(2);
    expect(sounds.playPop).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent('Hold still…');
  });

  it('moves a lone finger, the only one it has', () => {
    panel();
    pointer(area(), 'pointerdown', 1, 55, 57);
    pointer(area(), 'pointermove', 1, 105, 107);
    expect([fingersOf()[0].style.left, fingersOf()[0].style.top]).toEqual(['100px', '100px']);
  });

  it('keeps the finger that stays when the other lifts', () => {
    panel();
    twoDown();
    pointer(area(), 'pointerup', 2);
    const [left] = fingersOf();
    expect([left.style.left, left.style.top]).toEqual(['50px', '50px']);
    expect(left).toHaveClass('bg-team-1');
  });

  it('restarts the hold the moment a finger lifts and returns, not at the first time it was due', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    pointer(area(), 'pointerup', 2);
    pointer(area(), 'pointerdown', 2, 105, 207);
    act(() => {
      vi.advanceTimersByTime(1_100);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent('Hold still…');
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('leaves the result standing when a finger lifts after the pick', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    pointer(area(), 'pointerup', 1);
    pointer(area(), 'pointercancel', 2);
    expect(fingersOf()).toHaveLength(2);
    expect(status()).toHaveTextContent('Finger 2 goes first');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('takes new fingers again after Pick again, the old pick forgotten', () => {
    panel();
    twoDown();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    pointer(area(), 'pointerdown', 5, 55, 57);
    expect(fingersOf()).toHaveLength(1);
    expect(status()).toHaveTextContent('Waiting for 1 more');
    expect(fingersOf()[0]).not.toHaveClass('opacity-30');
    expect(fingersOf()[0]).toBeEmptyDOMElement();
  });

  describe('with the highlight running round', () => {
    beforeEach(() => stubMatchMedia(false));

    it('ticks once a step: twice round the fingers and on to the pick, then lands', () => {
      panel();
      twoDown();
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      // Finger 2 is picked (random 0.7): two rounds of two, then the second finger, 6 steps in all.
      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      expect(sounds.playTick).toHaveBeenCalledTimes(6);
      expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
      expect(status()).toHaveTextContent('Finger 2 goes first');
    });

    it('slows each step by the square of how far round it is, and waits a beat before landing', () => {
      const timeouts: number[] = [];
      const real = window.setTimeout.bind(window);
      vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
        timeouts.push(ms ?? 0);
        return real(fn, ms);
      }) as typeof window.setTimeout);
      panel();
      twoDown();
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      const hold = timeouts.indexOf(3000);
      expect(hold).toBeGreaterThanOrEqual(0);
      const after = timeouts.slice(hold + 1, hold + 7);
      const expected = [90, 100.4, 131.6, 183.6, 256.4, 260];
      expect(after).toHaveLength(6);
      after.forEach((ms, k) => expect(ms).toBeCloseTo(expected[k], 6));
    });

    it('ticks only with sound on', () => {
      panel(0, false);
      twoDown();
      act(() => {
        vi.advanceTimersByTime(6_000);
      });
      expect(sounds.playTick).not.toHaveBeenCalled();
      expect(status()).toHaveTextContent('Finger 2 goes first');
    });

    it('stops the run when Pick again is pressed part of the way round', () => {
      panel();
      twoDown();
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      expect(status()).toHaveTextContent('Picking…');
      const ticks = sounds.playTick.mock.calls.length;
      fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(sounds.playTick).toHaveBeenCalledTimes(ticks);
      expect(sounds.playFanfare).not.toHaveBeenCalled();
      expect(status()).toHaveTextContent('Put a finger down');
      // The pad is free for fingers again: the run's highlight no longer holds it.
      pointer(area(), 'pointerdown', 8, 55, 57);
      expect(fingersOf()).toHaveLength(1);
    });
  });

  it('draws no teams for individuals: chance is asked for once, for the pick alone', () => {
    const random = vi.fn(() => 0.7);
    panel(0, true, random);
    twoDown();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(random).toHaveBeenCalledTimes(1);
  });

  it('offers Start the timer only after the pick, beside Pick again', () => {
    render(
      <MemoryRouter>
        <FingersPanel players={2} teams={0} sound={false} random={() => 0.7} timerHref="/timer/mysterium" />
      </MemoryRouter>,
    );
    vi.spyOn(area(), 'getBoundingClientRect').mockReturnValue({ left: 5, top: 7, width: 400, height: 500 } as DOMRect);
    twoDown();
    expect(screen.queryByRole('link', { name: /Start the timer/ })).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    expect(screen.getByRole('link', { name: /Start the timer/ })).toHaveAttribute('href', '/timer/mysterium');
    expect(screen.getByRole('button', { name: 'Pick again' })).toBeInTheDocument();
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

  it('sets its label and arrow 8px apart, or 12px when told to fill', () => {
    const plain = menu();
    expect(trigger().firstElementChild).toHaveClass('gap-2');
    expect(trigger().firstElementChild).not.toHaveClass('gap-3');
    plain.unmount();
    render(
      <Dropdown label="Way" trigger="Wheel" width="w-full" fill>
        {() => null}
      </Dropdown>,
    );
    expect(trigger().firstElementChild).toHaveClass('gap-3');
    expect(trigger().firstElementChild).not.toHaveClass('gap-2');
    expect(trigger().firstElementChild!.lastElementChild!.tagName.toLowerCase()).toBe('svg');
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

describe('the score pad frame', () => {
  const inFrame = (wide?: boolean) =>
    render(
      <MemoryRouter>
        <ScorePadFrame name="Catan" wide={wide}>
          <p>pad</p>
        </ScorePadFrame>
      </MemoryRouter>,
    ).getByText('pad').parentElement!;
  it('holds a pad to 720px, unless the page is wide', () => {
    expect(inFrame()).toHaveClass('max-w-180');
    cleanup();
    expect(inFrame(true)).not.toHaveClass('max-w-180');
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
    // 900px window less 46px bottom, from a page jsdom puts at 0.
    expect(container.querySelector<HTMLElement>('.flex-col')!.style.minHeight).toBe('854px');
  });

  it("fills the screen the same on a game's own page", () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/first/catan']}>
        <Routes>
          <Route path="/first/:slug" element={<FirstPlayerPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(container.querySelector<HTMLElement>('.flex-col.gap-4[style]')!.style.minHeight).toBe('854px');
  });

  it("offers Team on a Card Deck game's page only for the games played in partnerships", () => {
    const columns = (url: string) => {
      const { container, unmount } = render(
        <CollectionFixture>
          <MemoryRouter initialEntries={[url]}>
            <Routes>
              <Route path="/first/:slug" element={<FirstPlayerPage />} />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
      const buttons = container.querySelector('.flex-wrap.items-center.gap-2')!.children.length;
      unmount();
      return buttons;
    };
    expect(columns('/first/card-deck?game=euchre')).toBe(3);
    expect(columns('/first/card-deck?game=hearts')).toBe(2);
    expect(columns('/first/card-deck')).toBe(2);
    expect(columns('/first/taboo')).toBe(3);
  });

  const quoted = (book: number) => ({
    startingTeam: { text: 'The first team starts.', sources: [{ book, page: 3, quote: 'starts' }] },
    teamNames: ['Red', 'Blue'],
  });
  const cardsFor = (entries: [string, unknown][]) => new Map(entries) as unknown as Map<string, GameCards>;
  const hogwarts = '/first/hogwarts-battle';

  it.each([
    ['the game’s second book', hogwarts, [['hogwarts-battle', { setup: quoted(2) }]], 'hogwarts-battle/game-2'],
    ['the game’s first book', hogwarts, [['hogwarts-battle', { setup: quoted(1) }]], 'hogwarts-battle'],
    [
      'the tab’s own book, for a fact on the tab’s card',
      `${hogwarts}?game=game-2`,
      [['hogwarts-battle.game-2', { setup: quoted(1) }]],
      'hogwarts-battle/game-2',
    ],
    [
      'the game’s book, for a tab with no card',
      `${hogwarts}?game=game-2`,
      [['hogwarts-battle', { setup: quoted(1) }]],
      'hogwarts-battle',
    ],
    [
      'the game’s book, for a tab with no setup card',
      `${hogwarts}?game=game-2`,
      [
        ['hogwarts-battle', { setup: quoted(1) }],
        ['hogwarts-battle.game-2', {}],
      ],
      'hogwarts-battle',
    ],
    [
      'the game’s book, for a tab whose card names no team',
      `${hogwarts}?game=game-2`,
      [
        ['hogwarts-battle', { setup: quoted(1) }],
        ['hogwarts-battle.game-2', { setup: {} }],
      ],
      'hogwarts-battle',
    ],
    [
      'its own sheet, for a Card Deck game’s card',
      '/first/card-deck?game=euchre',
      [['card-deck.euchre', { setup: quoted(1) }]],
      'card-deck/euchre',
    ],
  ])('opens the starting team’s page in %s', (_name, url, entries, book) => {
    render(
      <CollectionFixture cards={cardsFor(entries as [string, unknown][])}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/first/:slug" element={<FirstPlayerPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getByRole('link', { name: /3/ })).toHaveAttribute('href', `/rules/${book}?page=3`);
  });

  it('shows no page chip for a book past the game’s list', () => {
    render(
      <CollectionFixture cards={cardsFor([['hogwarts-battle', { setup: quoted(9) }]])}>
        <MemoryRouter initialEntries={[hogwarts]}>
          <Routes>
            <Route path="/first/:slug" element={<FirstPlayerPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getByText('The first team starts.')).toBeInTheDocument();
    expect(screen.queryByText('p.3')).not.toBeInTheDocument();
  });

  it('still shows a tab’s page when no cards came with the games', () => {
    render(
      <CollectionFixture cards={undefined}>
        <MemoryRouter initialEntries={[`${hogwarts}?game=game-2`]}>
          <Routes>
            <Route path="/first/:slug" element={<FirstPlayerPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
  });
});
