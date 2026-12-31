// The fingers picker of FirstPlayerPanels (split from FirstPlayerPanels.test.tsx).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FingersPanel from '../components/firstPlayer/FingersPanel';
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

describe('waking the sound for fingers', () => {
  // iOS counts a finger lifting as a tap, never one touching down.
  it.each([
    [true, 1],
    [false, 0],
  ])('with the sound %s, a lift anywhere wakes it %i times, until the panel goes', (sound, woken) => {
    const view = render(<FingersPanel players={3} teams={0} sound={sound} random={() => 0} />);
    fireEvent.pointerUp(document.body);
    expect(sounds.unlockSound).toHaveBeenCalledTimes(woken);
    view.unmount();
    fireEvent.pointerUp(document.body);
    expect(sounds.unlockSound).toHaveBeenCalledTimes(woken);
  });

  it('stops listening once the sound is switched off', () => {
    const panel = (sound: boolean) => <FingersPanel players={3} teams={0} sound={sound} random={() => 0} />;
    const view = render(panel(true));
    view.rerender(panel(false));
    fireEvent.pointerUp(document.body);
    expect(sounds.unlockSound).not.toHaveBeenCalled();
  });
});
