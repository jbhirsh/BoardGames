import { MemoryRouter } from 'react-router';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import FirstPlayerPicker from '../components/FirstPlayerPicker';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The first-player picker and panels. Chance, time and reduced motion
// are faked, so nothing waits.

const sounds = vi.hoisted(() => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  playClack: vi.fn(),
  playPotatoBeat: vi.fn(),
  playPotatoEnd: vi.fn(),
  playPop: vi.fn(),
  playEnd: vi.fn(),
  unlockSound: vi.fn(() => true),
}));
vi.mock('../client/tableSound', () => sounds);

/** A phone, with less motion asked for. */
const onPhone = (q: string) => q.includes('reduced-motion') || q === '(pointer: coarse)';
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Presses Spin and lets the wheel land: with less motion it does so at once, on a timer. */
const spinWheel = () => {
  vi.useFakeTimers();
  press('Spin');
  act(() => void vi.advanceTimersByTime(0));
  vi.useRealTimers();
};
/** A random that returns these in turn, then the last one for ever. */
const rolls = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
const choose = (menu: string | RegExp, row: string) => {
  press(menu);
  press(row);
};

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia(onPhone);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the three dropdown buttons', () => {
  it('opens the way menu, offers Fingers up to 5 players, and picks a way', () => {
    render(<FirstPlayerPicker />);
    press(/Way to pick/);
    expect(screen.getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual([
      'Hot potato',
      'Cards',
      'Fingers',
    ]);
    press('Cards');
    expect(screen.queryByRole('button', { name: 'Cards', pressed: false })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shuffle' })).toBeInTheDocument();
  });

  it('ticks the chosen way alone, and the Who menu closes after either choice', () => {
    render(<FirstPlayerPicker />);
    press(/Way to pick/);
    for (const b of screen.getAllByRole('button', { pressed: true })) expect(b.querySelector('svg')).not.toBeNull();
    const unchosen = screen.getAllByRole('button', { pressed: false });
    expect(unchosen.length).toBeGreaterThan(0);
    for (const b of unchosen) expect(b.querySelector('svg')).toBeNull();
    press('Cards');

    press(/Who: Individual/);
    press('Team');
    expect(screen.queryByRole('button', { name: 'Individual' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument();
    press(/Who: Team/);
    press('Individual');
    expect(screen.queryByRole('button', { name: 'Individual' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument();
  });

  it('drops Fingers, and falls back to the wheel, when there are more than 5 players', () => {
    render(<FirstPlayerPicker random={rolls(0)} />);
    choose(/Way to pick/, 'Fingers');
    expect(screen.getByText(/Everyone puts a finger down/)).toBeInTheDocument();
    press(/players\. Change/);
    press('Add player');
    press('Add player');
    expect(screen.queryByText(/Everyone puts a finger down/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Way to pick: Wheel' })).toBeInTheDocument();
    press(/Way to pick/);
    expect(screen.queryByRole('button', { name: 'Fingers' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cards' })).toBeInTheDocument();
  });

  it('names the teams, not players, in the cards of a team game', () => {
    localStorage.setItem(
      'first-player',
      JSON.stringify({ way: 'cards', team: true, players: 5, teams: 3, teamNames: ['', 'Owls'] }),
    );
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('status')).toHaveTextContent('Team A, pick a card');
    expect(screen.getAllByRole('button', { name: /^Card/ })).toHaveLength(3);
  });

  it('shows one person for Individual and two for Team, the teams count only for Team, and no players', () => {
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: /4 players\. Change/ })).toBeInTheDocument();
    choose(/Who: Individual/, 'Team');
    press(/2 teams\. Change/);
    expect(screen.getByLabelText('Team A name')).toBeInTheDocument();
    expect(screen.queryByLabelText('Player 1 name')).not.toBeInTheDocument();
  });

  it('puts a line on the wheel for each team, even with more teams than players', () => {
    localStorage.setItem('first-player', JSON.stringify({ way: 'wheel', team: true, players: 2, teams: 3 }));
    const { container } = render(<FirstPlayerPicker />);
    const names = [...container.querySelectorAll('[data-testid="wheel"] span')].map((n) => n.textContent);
    expect(new Set(names.filter(Boolean))).toEqual(new Set(['Team A', 'Team B', 'Team C']));
  });

  it('does not offer Fingers in a team game, and a saved Fingers choice shows the wheel', () => {
    localStorage.setItem('first-player', JSON.stringify({ way: 'fingers', team: true, players: 3, teams: 2 }));
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
    press(/Way to pick/);
    expect(screen.queryByRole('button', { name: 'Fingers' })).not.toBeInTheDocument();
  });

  it('closes a menu on Escape and keeps the choices after a reload', () => {
    const first = render(<FirstPlayerPicker />);
    press(/Way to pick/);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Hot potato' })).not.toBeInTheDocument();
    choose(/Way to pick/, 'Cards');
    first.unmount();
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Shuffle' })).toBeInTheDocument();
  });

  it('offers no Fingers without a touch screen, and shows the wheel for a saved choice it keeps', () => {
    const saved = JSON.stringify({ way: 'fingers', team: false, players: 3, teams: 2 });
    localStorage.setItem('first-player', saved);
    const media = stubMatchMedia((q) => q.includes('reduced-motion'));
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Way to pick: Wheel' })).toBeInTheDocument();
    press(/Way to pick/);
    expect(screen.queryByRole('button', { name: 'Fingers' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('first-player')!)).toMatchObject({ way: 'fingers' });
    act(() => media.set(onPhone));
    expect(screen.getByRole('button', { name: 'Way to pick: Fingers' })).toBeInTheDocument();
  });

  it('ignores a saved choice that is not one', () => {
    localStorage.setItem('first-player', JSON.stringify({ way: 'dice', team: 'yes', players: 99 }));
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
  });

  it("shows the game's own rule with its page above the panel", () => {
    render(<FirstPlayerPicker rule={{ rule: 'The youngest goes first.', page: 3 }} />);
    expect(screen.getByText('p.3')).toBeInTheDocument();
    expect(screen.queryByText(/The rulebook says/)).not.toBeInTheDocument();
    expect(screen.getByText('The youngest goes first.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Who: Individual/ })).toBeInTheDocument();
  });

  it('opens the rulebook at the rule’s page from a blue page chip, with no words about what says it', () => {
    render(
      <MemoryRouter>
        <FirstPlayerPicker rule={{ rule: 'The youngest goes first.', page: 3 }} rulebookHref="/rules/azul?page=3" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Rulebook, p.3' })).toHaveAttribute('href', '/rules/azul?page=3');
    expect(screen.getByText('p.3')).toBeInTheDocument();
  });

  it('picks only a player of the team the rule names, with no Individual or Team choice', () => {
    render(<FirstPlayerPicker rule={{ rule: 'Team Glad goes first.', page: 1, within: 'Team Glad' }} />);
    expect(screen.queryByRole('button', { name: /Who:/ })).not.toBeInTheDocument();
    press(/4 players on the team\. Change/);
    expect(screen.getByRole('list', { name: 'Names' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeInTheDocument();
    expect(screen.queryByText('Teams')).not.toBeInTheDocument();
  });
});

describe('a game played one by one', () => {
  it('offers no Team choice, even when Team was saved from another game', () => {
    localStorage.setItem(
      'first-player',
      JSON.stringify({ way: 'wheel', team: true, players: 4, teams: 2, names: [], teamNames: [] }),
    );
    render(<FirstPlayerPicker teamPlay={false} />);
    expect(screen.queryByRole('button', { name: /Who:/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Teams')).not.toBeInTheDocument();
  });
});

describe('the wheel', () => {
  it('stops on a player, says so in words, and chimes', () => {
    // 0.6 of 4 players: player 3.
    render(<FirstPlayerPicker random={rolls(0.6, 0)} />);
    spinWheel();
    expect(screen.getByRole('status')).toHaveTextContent('Player 3 goes first');
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(sounds.unlockSound).toHaveBeenCalled();
  });

  it('names the winner’s team in a team game', () => {
    render(<FirstPlayerPicker random={rolls(0, 0)} />);
    choose(/Who: Individual/, 'Team');
    spinWheel();
    expect(screen.getByRole('status')).toHaveTextContent(/Team A goes first/);
  });

  it('uses the names typed in the players menu, and keeps them after a reload', () => {
    const { unmount } = render(<FirstPlayerPicker random={rolls(0.6, 0)} />);
    press(/players\. Change/);
    fireEvent.change(screen.getByLabelText('Player 3 name'), { target: { value: 'Maya' } });
    spinWheel();
    expect(screen.getByText(/goes first/, { selector: '[role=status]' })).toHaveTextContent('Maya goes first');
    unmount();
    render(<FirstPlayerPicker random={rolls(0.6, 0)} />);
    press(/players\. Change/);
    expect(screen.getByLabelText('Player 3 name')).toHaveValue('Maya');
  });

  it('remembers the players typed when the pick lands, and offers them under a box (#626)', () => {
    render(<FirstPlayerPicker random={rolls(0.6, 0)} />);
    press(/players\. Change/);
    fireEvent.change(screen.getByLabelText('Player 3 name'), { target: { value: 'Maya' } });
    expect(localStorage.getItem('gameroom:player-names')).toBeNull();
    spinWheel();
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Maya']);
    fireEvent.change(screen.getByLabelText('Player 3 name'), { target: { value: '' } });
    fireEvent.focus(screen.getByLabelText('Player 1 name'));
    expect(
      within(screen.getByRole('group', { name: 'Recent players' })).getByRole('button', { name: 'Maya' }),
    ).toBeInTheDocument();
  });

  it('clears the names from inside the players menu, which stays open, and Escape closes only the list', () => {
    localStorage.setItem('gameroom:player-names', JSON.stringify(['Maya', 'Leo']));
    render(<FirstPlayerPicker random={rolls(0.6, 0)} />);
    press(/players\. Change/);
    const box = screen.getByLabelText('Player 1 name');
    fireEvent.focus(box);
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Recent players' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
    fireEvent.click(box);
    const list = screen.getByRole('group', { name: 'Recent players' });
    fireEvent.pointerDown(within(list).getByRole('button', { name: 'Clear all' }));
    fireEvent.click(within(list).getByRole('button', { name: 'Clear all' }));
    const sheet = screen.getByRole('dialog', { name: 'Clear all names?' });
    const yes = within(sheet).getByRole('button', { name: 'Clear all' });
    fireEvent.pointerDown(yes);
    fireEvent.click(yes);
    expect(localStorage.getItem('gameroom:player-names')).toBeNull();
    // The menu is still open.
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
  });

  it("doesn't remember a team game's names", () => {
    render(<FirstPlayerPicker random={rolls(0, 0)} />);
    choose(/Who: Individual/, 'Team');
    press(/2 teams\. Change/);
    fireEvent.change(screen.getByLabelText('Team A name'), { target: { value: 'Owls' } });
    spinWheel();
    expect(localStorage.getItem('gameroom:player-names')).toBeNull();
  });

  it('names a team, with its colour, beside the winner', () => {
    render(<FirstPlayerPicker random={rolls(0, 0)} />);
    choose(/Who: Individual/, 'Team');
    press(/2 teams\. Change/);
    fireEvent.change(screen.getByLabelText('Team A name'), { target: { value: 'Owls' } });
    fireEvent.change(screen.getByLabelText('Team B name'), { target: { value: 'Foxes' } });
    spinWheel();
    expect(screen.getByText(/goes first/, { selector: '[role=status]' })).toHaveTextContent(/Owls goes first/);
  });

  it('has no sound control, and chimes when it picks', () => {
    render(<FirstPlayerPicker random={rolls(0.1, 0)} />);
    expect(screen.queryByRole('button', { name: 'Sound' })).not.toBeInTheDocument();
    spinWheel();
    expect(sounds.unlockSound).toHaveBeenCalled();
  });
});

describe('cards', () => {
  it('turns each tapped card to Pass it on until the first one, which ends the round', () => {
    // 4 players, the 3rd card (index 2) is the 1st.
    render(<FirstPlayerPicker random={rolls(0.55)} />);
    choose(/Way to pick/, 'Cards');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1, pick a card');
    fireEvent.click(screen.getByRole('button', { name: 'Card 4, face down' }));
    expect(screen.getByRole('status')).toHaveTextContent('Player 2, pick a card');
    fireEvent.click(screen.getByRole('button', { name: 'Card 3, face down' }));
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 goes first');
    expect(screen.getByRole('button', { name: 'Card: 1st' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Card: Pass it on' })).toBeInTheDocument();
    // The cards left face down can't be turned any more.
    expect(screen.getByRole('button', { name: 'Card 1, face down' })).toBeDisabled();
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('deals again on Pick again', () => {
    render(<FirstPlayerPicker random={rolls(0, 0.9)} />);
    choose(/Way to pick/, 'Cards');
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    press('Pick again');
    expect(screen.getAllByRole('button', { name: /face down/ })).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Card 1, face down' }));
    expect(screen.getByRole('button', { name: 'Card: Pass it on' })).toBeInTheDocument();
  });
});

describe('hot potato', () => {
  it('beats, then ends on a buzz and a ping after a time nobody is told', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    render(<FirstPlayerPicker random={rolls(0)} />);
    choose(/Way to pick/, 'Hot potato');
    press('Start');
    expect(screen.getByRole('status')).toHaveTextContent('Timer is running…');
    expect(sounds.playPotatoBeat).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(9_000);
    });
    expect(sounds.playPotatoEnd).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    // random 0 is the shortest: 10 seconds.
    expect(sounds.playPotatoEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Time’s up');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeEnabled();
  });
});

describe('fingers', () => {
  /** A pointer event with the id jsdom's MouseEvent lacks. */
  function pointer(target: Element, type: string, id: number, x = 10, y = 10) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: id });
    fireEvent(target, event);
  }

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));

  function area() {
    return screen.getByRole('group', { name: 'Touch area' });
  }
  function openFingers(players = 2) {
    localStorage.setItem('first-player', JSON.stringify({ way: 'fingers', team: false, players, teams: 2 }));
    render(<FirstPlayerPicker random={rolls(0.7)} />);
  }

  it('waits for the second finger, then picks one after they hold still', () => {
    openFingers();
    pointer(area(), 'pointerdown', 1);
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for 1 more');
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    pointer(area(), 'pointerdown', 2, 100, 100);
    expect(screen.getByRole('status')).toHaveTextContent('Hold still…');
    act(() => {
      vi.advanceTimersByTime(2_900);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    // random 0.7 of 2 fingers: the second.
    expect(screen.getByRole('status')).toHaveTextContent('Finger 2 goes first');
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('starts the hold over when another finger lands, and takes no sixth', () => {
    openFingers(5);
    for (let id = 1; id <= 6; id++) pointer(area(), 'pointerdown', id, id * 20, 10);
    expect(area().children).toHaveLength(5);
    pointer(area(), 'pointerup', 5);
    act(() => {
      vi.advanceTimersByTime(2_900);
    });
    pointer(area(), 'pointerdown', 7, 200, 200);
    act(() => {
      vi.advanceTimersByTime(2_900);
    });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });

  it('leaves the result as it is when someone touches down after it, until Pick again', () => {
    openFingers();
    pointer(area(), 'pointerdown', 1);
    pointer(area(), 'pointerdown', 2, 90, 90);
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    pointer(area(), 'pointerup', 1);
    pointer(area(), 'pointerup', 2);
    pointer(area(), 'pointerdown', 3, 50, 50);
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Finger 2 goes first');
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    press('Pick again');
    pointer(area(), 'pointerdown', 4, 50, 50);
    expect(area().children).toHaveLength(1);
  });

  it('keeps the result when fingers lift, and clears it on Pick again', () => {
    openFingers();
    pointer(area(), 'pointerdown', 1);
    pointer(area(), 'pointerdown', 2, 90, 90);
    act(() => {
      vi.advanceTimersByTime(3_100);
    });
    pointer(area(), 'pointerup', 1);
    pointer(area(), 'pointerup', 2);
    expect(within(screen.getByRole('status')).queryByText(/goes first/)).toBeInTheDocument();
    press('Pick again');
    expect(screen.getByRole('status')).toHaveTextContent('Put a finger down');
  });
});
