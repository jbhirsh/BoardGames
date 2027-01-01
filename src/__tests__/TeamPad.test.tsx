import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TeamPad from '../components/TeamPad';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { CollectionFixture } from './helpers/GamesFixture';
import { startPad } from './helpers/startPad';
import { TEAM_GAMES, type TeamGameId } from './helpers/padRules';
import { TEAM_TEXT } from '../components/timerClasses';
import { MAX_COUNT, emptyTurn, freshSave, type TeamSave } from '../utils/teamPad';

// TeamPad with saved games in storage for late turns, and a fake clock.

// Pads ask through useConfirm; here window.confirm's spy answers. ConfirmSheet.test.tsx covers the sheet.
vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const sounds = vi.hoisted(() => ({ playEnd: vi.fn(), playFanfare: vi.fn(), unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', () => sounds);

const SCORE = (game: TeamGameId) => `gameroom:score:${game}`;

function renderPad(game: TeamGameId = 'taboo') {
  return render(
    <MemoryRouter>
      <TeamPad game={game} rules={TEAM_GAMES[game]} />
    </MemoryRouter>,
  );
}

/** A saved game of `game` with `over` and a log of turns, each a list of counts. */
function saveGame(game: TeamGameId, over: Partial<TeamSave>) {
  const rules = TEAM_GAMES[game];
  const base = freshSave(rules);
  const save = { ...base, ...over };
  save.draft = over.draft ?? emptyTurn(rules, save.two);
  localStorage.setItem(SCORE(game), JSON.stringify(save));
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const more = (label: string, times = 1) => {
  for (let i = 0; i < times; i++) press(`More ${label}`);
};
const endTurn = () => press(/^End (turn|the game)/);
const score = (name: string) =>
  screen.getByLabelText((label) => label.startsWith(`${name}: `) && /^\d+$/.test(label.slice(name.length + 2)));
const stored = (game: TeamGameId = 'taboo') => localStorage.getItem(SCORE(game));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('the saved game', () => {
  it('is written once the setup is saved, and forgotten when New game starts over', () => {
    renderPad();
    expect(stored()).toBeNull();
    press('Start');
    expect(JSON.parse(stored()!)).toMatchObject({ two: false, turns: 3, log: [], draft: [0, 0] });
    more('Cards guessed');
    expect(JSON.parse(stored()!)).toMatchObject({ draft: [1, 0] });
    press('New game');
    expect(stored()).toBeNull();
  });

  it('starts at the setup for a stored value it cannot read', () => {
    localStorage.setItem(SCORE('taboo'), '{not json');
    renderPad();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('the turn rows’ icons', () => {
  const pictures = () => [...document.querySelectorAll('[data-picture]')].map((e) => e.getAttribute('data-picture'));

  it('are pictures where a row has one, and drawn glyphs where it has none', () => {
    const rules = {
      ...TEAM_GAMES.taboo,
      kinds: [
        { id: 'guessed', label: 'Guessed', note: '', points: 1, to: 'self' as const },
        { id: 'other', label: 'Something else', note: '', points: 1, to: 'other' as const },
      ],
    };
    render(
      <MemoryRouter>
        <CollectionFixture>
          <TeamPad game="taboo" rules={rules} />
        </CollectionFixture>
      </MemoryRouter>,
    );
    press('Start');
    expect(pictures()).toEqual(['card-stack']);
  });
});

describe('the setup', () => {
  it('falls back to Team 1 and Team 2 for a name of spaces', () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Team 2 name'), { target: { value: ' Owls ' } });
    press('Start');
    expect(screen.getByRole('heading', { name: 'Team 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Team 1: 0')).toBeInTheDocument();
    expect(screen.getByLabelText('Owls: 0')).toBeInTheDocument();
  });

  it('keeps the second name when the first is typed, and the first when the second is', () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('Team 2 name'), { target: { value: 'B' } });
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('A');
    expect(screen.getByLabelText('Team 2 name')).toHaveValue('B');
  });

  it("shows Poetry's team rules, and its two-player rules once that is switched on", () => {
    renderPad('poetry-for-neanderthals');
    press('Scoring Rules');
    expect(screen.getByText('NO! or skipped: 1 point to the other team')).toBeInTheDocument();
    expect(screen.queryByText('A skipped card costs 1 point')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    expect(screen.getByText('A skipped card costs 1 point')).toBeInTheDocument();
    expect(screen.queryByText('NO! or skipped: 1 point to the other team')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
  });

  it('starts the two-player turn with the kinds a skip belongs to', () => {
    renderPad('poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    press('Start');
    expect(screen.getByRole('button', { name: 'More Skipped' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More NO! or skipped' })).toBeNull();
  });
});

describe('the setup fields', () => {
  it('shows the placeholders, the turns label of the way being set up, and keeps the turns to 1 to 9', () => {
    renderPad('poetry-for-neanderthals');
    expect(screen.getByLabelText('Team 1 name')).toHaveAttribute('placeholder', 'Team 1');
    expect(screen.getByLabelText('Team 2 name')).toHaveAttribute('placeholder', 'Team 2');
    expect(screen.getByText('Turns each')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    expect(screen.getByLabelText('Player 2 name')).toHaveAttribute('placeholder', 'Player 2');
    expect(screen.getByText('Turns each as Poet')).toBeInTheDocument();
    const turns = () => screen.getByRole('button', { name: 'Fewer turns' }).nextElementSibling!;
    expect(turns()).toHaveTextContent('3');
    press('More turns');
    expect(turns()).toHaveTextContent('4');
    press('Fewer turns');
    press('Fewer turns');
    press('Fewer turns');
    expect(turns()).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Fewer turns' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More turns' })).toBeEnabled();
    for (let i = 0; i < 8; i++) press('More turns');
    expect(turns()).toHaveTextContent('9');
    expect(screen.getByRole('button', { name: 'More turns' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fewer turns' })).toBeEnabled();
    press('Fewer turns');
    expect(turns()).toHaveTextContent('8');
    expect(screen.getByRole('button', { name: 'More turns' })).toBeEnabled();
  });

  it('keeps a two-player setup for the next time the pad is opened, and saves none until one is edited', () => {
    const first = renderPad('poetry-for-neanderthals');
    expect(localStorage.getItem('gameroom:score:setup:poetry-for-neanderthals')).toBeNull();
    fireEvent.click(screen.getByRole('switch'));
    first.unmount();
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('switch')).toBeChecked();
  });

  it('keeps the names and turns typed before Start when New game goes back to the setup', () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    press('More turns');
    press('Start');
    press('New game');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('Owls');
    expect(screen.getByLabelText('Team 2 name')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Fewer turns' }).nextElementSibling).toHaveTextContent('4');
  });
});

describe('a turn', () => {
  it('counts down to nothing and no further, and writes the sign of a zero', () => {
    renderPad('caroling-charades');
    press('Start');
    expect(screen.getByRole('button', { name: 'Fewer Carols guessed' })).toBeDisabled();
    expect(screen.getByText('+0')).toBeInTheDocument();
    more('Carols guessed', 2);
    expect(screen.getByRole('button', { name: 'Fewer Carols guessed' })).toBeEnabled();
    press('Fewer Carols guessed');
    expect(screen.getByText('+1')).toBeInTheDocument();
    press('Fewer Carols guessed');
    expect(screen.getByRole('button', { name: 'Fewer Carols guessed' })).toBeDisabled();
  });

  it('counts up to 99 and no further', () => {
    saveGame('caroling-charades', { draft: [MAX_COUNT - 2] });
    renderPad('caroling-charades');
    more('Carols guessed');
    expect(screen.getByRole('button', { name: 'More Carols guessed' })).toBeEnabled();
    more('Carols guessed');
    expect(screen.getByRole('button', { name: 'More Carols guessed' })).toBeDisabled();
    press('Fewer Carols guessed');
    expect(screen.getByText('+98')).toBeInTheDocument();
  });

  it("names the other team in a squeak's note, whichever team is playing", () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    press('Start');
    expect(screen.getByText('1 point to Team 2 each')).toBeInTheDocument();
    endTurn();
    expect(screen.getByText('1 point to Owls each')).toBeInTheDocument();
  });

  it('puts nothing under a kind of point that has no note', () => {
    const rules = TEAM_GAMES.taboo;
    render(
      <MemoryRouter>
        <TeamPad game="taboo" rules={{ ...rules, kinds: rules.kinds.map((k, i) => (i ? k : { ...k, note: '' })) }} />
      </MemoryRouter>,
    );
    press('Start');
    const [first, second] = rules.kinds.map((k) => screen.getByText(k.label));
    expect(first.children).toHaveLength(0);
    expect(second.children).toHaveLength(1);
  });

  it("colours the playing team's name with its own colour", () => {
    renderPad();
    press('Start');
    const heading = screen.getByRole('heading', { name: 'Team 1' });
    expect(heading).toHaveClass(TEAM_TEXT[0]);
    expect(heading).not.toHaveClass(TEAM_TEXT[1]);
    endTurn();
    expect(screen.getByRole('heading', { name: 'Team 2' })).toHaveClass(TEAM_TEXT[1]);
  });

  it("lists Poetry's two-player rules in the turn, and its team rules for teams", () => {
    renderPad('poetry-for-neanderthals');
    press('Start');
    press('Scoring Rules');
    expect(screen.getByText('NO! or skipped: 1 point to the other team')).toBeInTheDocument();
    expect(screen.queryByText('A skipped card costs 1 point')).toBeNull();
    cleanup();
    localStorage.clear();
    renderPad('poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    press('Start');
    press('Scoring Rules');
    expect(screen.getByText('A skipped card costs 1 point')).toBeInTheDocument();
    expect(screen.queryByText('NO! or skipped: 1 point to the other team')).toBeNull();
  });

  it('says the other team gets a squeak only when it did, and names who plays next', () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    press('Start');
    expect(screen.queryByText('Team 2 gets')).toBeNull();
    expect(screen.getByRole('button', { name: 'End turn · Team 2 is next' })).toBeInTheDocument();
    more('Squeaked or skipped', 2);
    expect(screen.getByText('Team 2 gets')).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('heading', { name: 'Team 2' })).toBeInTheDocument();
    more('Squeaked or skipped');
    expect(screen.getByText('Owls gets')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End turn · Owls is next' })).toBeInTheDocument();
  });

  it('outlines the team whose turn it is, and hands the outline on at End turn', () => {
    renderPad();
    press('Start');
    const pill = (name: string) => screen.getByLabelText(`${name}: 0`).parentElement!;
    expect(pill('Team 1')).toHaveClass('border-blue');
    expect(pill('Team 2')).not.toHaveClass('border-blue');
    endTurn();
    expect(pill('Team 1')).not.toHaveClass('border-blue');
    expect(pill('Team 2')).toHaveClass('border-blue');
  });

  it('shows a negative total with a true minus for a two-player skip', () => {
    renderPad('poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    press('Start');
    more('Skipped', 2);
    expect(screen.getByText('−2')).toBeInTheDocument();
    expect(screen.getByText('This turn')).toBeInTheDocument();
  });

  it('keeps a count to 99', () => {
    saveGame('caroling-charades', { draft: [MAX_COUNT - 1] });
    renderPad('caroling-charades');
    more('Carols guessed', 4);
    expect(screen.getByText('+99')).toBeInTheDocument();
  });

  it("names the last turn of a two-player game 'End the game', and no other turn of it or of a team game", () => {
    saveGame('poetry-for-neanderthals', { two: true, turns: 2, log: [[1, 0, 0]] });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('button', { name: /^End turn · / })).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: /^End turn · / })).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End the game' })).toBeInTheDocument();
  });

  it('names no turn of a team game the last one, whatever has been played', () => {
    saveGame('taboo', {
      turns: 3,
      log: [
        [1, 0],
        [1, 0],
        [1, 0],
        [1, 0],
        [2, 0],
      ],
    });
    renderPad();
    expect(screen.getByRole('button', { name: /^End turn · / })).toBeInTheDocument();
  });

  it('counts a one-turn two-player game as at its last turn from the start', () => {
    saveGame('poetry-for-neanderthals', { two: true, turns: 1, log: [] });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('button', { name: /^End turn · / })).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End the game' })).toBeInTheDocument();
  });
});

describe('the timer', () => {
  it('starts, pauses, resumes and resets, unlocking the sound on each press of its button', () => {
    renderPad();
    press('Start');
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    press(/^Start the timer/);
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    press(/^Pause/);
    expect(screen.getByRole('button', { name: /^Resume the timer/ })).toBeInTheDocument();
    press(/^Resume the timer/);
    expect(screen.getByRole('button', { name: /^Pause/ })).toBeInTheDocument();
    expect(sounds.unlockSound).toHaveBeenCalledTimes(3);
    press(/^Reset the timer/);
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toHaveTextContent('1:00');
  });

  it("shows Time's up at the end, and pressing it starts the turn over", () => {
    vi.useFakeTimers();
    renderPad();
    press('Start');
    press(/^Start the timer/);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(sounds.playEnd).toHaveBeenCalledTimes(1);
    const up = screen.getByRole('button', { name: /^Reset the timer/ });
    expect(up).toHaveTextContent('0:00');
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    fireEvent.click(up);
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toHaveTextContent('1:00');
    expect(sounds.unlockSound).toHaveBeenCalledTimes(2);
  });

  it('is put back for the next team when a turn ends, and when a new game starts', () => {
    renderPad();
    press('Start');
    press(/^Start the timer/);
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    endTurn();
    expect(sounds.unlockSound).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toBeInTheDocument();
    press(/^Start the timer/);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    press('Start');
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toBeInTheDocument();
  });
});

describe('the round', () => {
  it('counts rounds out of the turns each, and calls an extra one the tie-break', () => {
    renderPad();
    press('Start');
    expect(screen.getByText('Round 1 of 3')).toBeInTheDocument();
    endTurn();
    expect(screen.getByText('Round 1 of 3')).toBeInTheDocument();
    endTurn();
    expect(screen.getByText('Round 2 of 3')).toBeInTheDocument();
  });

  it('is Round 1 of 1 on the last, and a tie after it is one more round', () => {
    saveGame('taboo', { turns: 1, log: [[2, 0]] });
    renderPad();
    expect(screen.getByText('Round 1 of 1')).toBeInTheDocument();
    more('Cards guessed', 2);
    endTurn();
    expect(screen.queryByRole('region', { name: 'Result' })).toBeNull();
    expect(screen.getByText('Tie-break round')).toBeInTheDocument();
    expect(screen.queryByText(/^Round \d+ of/)).toBeNull();
  });
});

describe('the timer pill', () => {
  it('shows only its main button until the clock has started, and again once it is up', () => {
    vi.useFakeTimers();
    renderPad();
    press('Start');
    const pill = screen.getByRole('group', { name: 'Timer' });
    expect(pill.querySelectorAll('button')).toHaveLength(1);
    press(/^Start the timer/);
    expect(pill.querySelectorAll('button')).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(pill.querySelectorAll('button')).toHaveLength(1);
  });

  it('turns amber and blinks only for the last 10 seconds of a running turn, red once it is up', () => {
    vi.useFakeTimers();
    renderPad();
    press('Start');
    const pill = screen.getByRole('group', { name: 'Timer' });
    expect(pill).not.toHaveClass('animate-time-warn');
    press(/^Start the timer/);
    act(() => {
      vi.advanceTimersByTime(49_000);
    });
    expect(screen.getByRole('button', { name: /^Pause/ })).toHaveTextContent('0:11');
    expect(pill).not.toHaveClass('animate-time-warn');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /^Pause/ })).toHaveTextContent('0:10');
    expect(pill).toHaveClass('animate-time-warn');
    press(/^Pause/);
    expect(pill).not.toHaveClass('animate-time-warn');
    press(/^Resume the timer/);
    expect(pill).toHaveClass('animate-time-warn');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(pill).not.toHaveClass('animate-time-warn');
    expect(pill).toHaveClass('text-error-fg');
  });

  it('is not amber while idle or running with time to spare', () => {
    renderPad();
    press('Start');
    press(/^Start the timer/);
    expect(screen.getByRole('group', { name: 'Timer' })).not.toHaveClass('animate-time-warn');
    expect(screen.getByRole('group', { name: 'Timer' })).not.toHaveClass('text-error-fg');
  });
});

describe('Undo last turn', () => {
  it('is offered only once a turn has been ended, and gone at a new game', () => {
    renderPad();
    press('Start');
    expect(screen.queryByRole('button', { name: 'Undo last turn' })).toBeNull();
    more('Cards guessed');
    endTurn();
    expect(screen.getByRole('button', { name: 'Undo last turn' })).toBeInTheDocument();
    press('Undo last turn');
    expect(screen.queryByRole('button', { name: 'Undo last turn' })).toBeNull();
  });

  it('takes the last turn back: its counts return to the steppers, the score and the turn go back', () => {
    renderPad();
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    press('Start');
    more('Cards guessed', 3);
    more('Squeaked or skipped');
    endTurn();
    expect(score('Owls')).toHaveTextContent('3');
    expect(score('Team 2')).toHaveTextContent('1');
    more('Cards guessed', 2);
    endTurn();
    expect(score('Team 2')).toHaveTextContent('3');
    press('Undo last turn');
    expect(screen.getByRole('heading', { name: 'Team 2' })).toBeInTheDocument();
    expect(score('Team 2')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' }).nextElementSibling).toHaveTextContent('2');
    expect(JSON.parse(stored()!)).toMatchObject({ log: [[3, 1]], draft: [2, 0] });
    press('Undo last turn');
    expect(screen.getByRole('heading', { name: 'Owls' })).toBeInTheDocument();
    expect(score('Owls')).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' }).nextElementSibling).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: 'Fewer Squeaked or skipped' }).nextElementSibling).toHaveTextContent('1');
    expect(JSON.parse(stored()!)).toMatchObject({ log: [], draft: [3, 1] });
  });

  it('puts the timer back to the full turn', () => {
    vi.useFakeTimers();
    saveGame('taboo', { log: [[2, 0]] });
    renderPad();
    press(/^Start the timer/);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('button', { name: /^Pause/ })).toHaveTextContent('0:55');
    press('Undo last turn');
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toHaveTextContent('1:00');
  });

  it('is there on a finished game too, and reopens it', () => {
    saveGame('taboo', {
      turns: 1,
      log: [
        [2, 0],
        [0, 0],
      ],
    });
    renderPad();
    expect(screen.getByRole('region', { name: 'Result' })).toBeInTheDocument();
    press('Undo last turn');
    expect(screen.queryByRole('region', { name: 'Result' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Turn' })).toBeInTheDocument();
  });
});

describe('New game', () => {
  it('asks before clearing scores, and keeps the game when told not to', () => {
    saveGame('taboo', { log: [[2, 0]] });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPad();
    press('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(score('Team 1')).toHaveTextContent('2');
    expect(stored()).not.toBeNull();
    confirm.mockReturnValue(true);
    press('New game');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('does not ask when nothing is scored yet, and asks again for a game that is over', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPad();
    press('Start');
    press('New game');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    cleanup();
    saveGame('taboo', {
      turns: 1,
      log: [
        [2, 0],
        [0, 0],
      ],
    });
    renderPad();
    press('New game');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    // A finished game's result is cleared as well, so it asks.
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('keeps a two-player slate two-player, with its turns', () => {
    saveGame('poetry-for-neanderthals', { two: true, names: ['Ann', 'Bo'], turns: 2, log: [[1, 0, 0]] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPad('poetry-for-neanderthals');
    press('New game');
    expect(screen.getByRole('switch', { name: 'Two players' })).toBeChecked();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ann');
    press('Start');
    expect(screen.getByText('This turn')).toBeInTheDocument();
    expect(JSON.parse(stored('poetry-for-neanderthals')!)).toMatchObject({ two: true, log: [], draft: [0, 0, 0] });
  });

  it('puts the same teams back at the setup, with no scores', () => {
    saveGame('taboo', { names: ['Owls', 'Cats'], turns: 5, log: [[1, 0]] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPad();
    press('New game');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('Owls');
    expect(screen.getByLabelText('Team 2 name')).toHaveValue('Cats');
    expect(screen.getByRole('button', { name: 'Fewer turns' }).nextElementSibling).toHaveTextContent('5');
    expect(stored()).toBeNull();
    press('Start');
    expect(score('Owls')).toHaveTextContent('0');
    expect(screen.queryByRole('button', { name: 'Undo last turn' })).toBeNull();
  });
});

describe('the result', () => {
  const over = (game: TeamGameId, extra: Partial<TeamSave>) => saveGame(game, extra);

  it('names the team that won', () => {
    over('taboo', {
      turns: 1,
      names: ['Owls', 'Cats'],
      log: [
        [1, 0],
        [3, 0],
      ],
    });
    renderPad();
    const pill = (name: string) => screen.getByLabelText((label) => label.startsWith(`${name}: `)).parentElement!;
    expect(screen.getByRole('status')).toHaveTextContent('Cats won.by 2 points');
    expect(pill('Cats')).toHaveClass('sc-win');
    expect(pill('Owls')).not.toHaveClass('sc-win');
    expect(pill('Cats')).not.toHaveClass('border-blue');
    expect(pill('Owls')).not.toHaveClass('border-blue');
  });

  it('names the first team when it is ahead', () => {
    over('taboo', {
      turns: 1,
      log: [
        [4, 0],
        [1, 0],
      ],
    });
    renderPad();
    const pill = (name: string) => screen.getByLabelText((label) => label.startsWith(`${name}: `)).parentElement!;
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.');
    expect(pill('Team 1')).toHaveClass('sc-win');
    expect(pill('Team 2')).not.toHaveClass('sc-win');
  });

  it('writes one point and one card in the singular, any other count in the plural', () => {
    over('taboo', {
      turns: 1,
      log: [
        [2, 0],
        [1, 0],
      ],
    });
    renderPad();
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.by 1 point');
    cleanup();
    localStorage.clear();
    over('taboo', {
      turns: 1,
      log: [
        [5, 0],
        [1, 0],
      ],
    });
    renderPad();
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.by 4 points');
    cleanup();
    localStorage.clear();
    over('caroling-charades', { turns: 1, log: [[2], [1]] });
    renderPad('caroling-charades');
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.by 1 card');
    cleanup();
    localStorage.clear();
    over('caroling-charades', { turns: 1, log: [[4], [1]] });
    renderPad('caroling-charades');
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.by 3 cards');
  });

  it("rates Poetry's winning team under the headline, and Taboo has no rating", () => {
    over('poetry-for-neanderthals', {
      turns: 1,
      log: [
        [2, 0, 0],
        [0, 0, 0],
      ],
    });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('status')).toHaveTextContent('Team 1 won.by 2 pointsThis Team Bad');
    cleanup();
    localStorage.clear();
    over('taboo', {
      turns: 1,
      log: [
        [2, 0],
        [0, 0],
      ],
    });
    renderPad();
    expect(screen.getByRole('status')).toHaveTextContent(/^Team 1 won\.by 2 points$/);
  });

  it("names the Poet in a two-player rating, whichever of Poetry's ratings it is", () => {
    over('poetry-for-neanderthals', {
      two: true,
      turns: 1,
      names: ['Ann', ''],
      log: [
        [2, 0, 0],
        [0, 0, 0],
      ],
    });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('status')).toHaveTextContent(/^Ann Bad$/);
    cleanup();
    localStorage.clear();
    over('poetry-for-neanderthals', {
      two: true,
      turns: 1,
      names: ['Ann', ''],
      log: [
        [31, 0, 0],
        [0, 0, 0],
      ],
    });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('status')).toHaveTextContent(/^Ann Have Much Big Brain$/);
    cleanup();
    localStorage.clear();
    over('poetry-for-neanderthals', {
      two: true,
      turns: 1,
      names: ['Ann', ''],
      log: [
        [50, 0, 0],
        [0, 0, 0],
      ],
    });
    renderPad('poetry-for-neanderthals');
    expect(screen.getByRole('status')).toHaveTextContent(/^A Stunning Evolutionary Exemplar$/);
  });

  it('hides the turn and the Scoring Rules once the game is over', () => {
    over('taboo', {
      turns: 1,
      log: [
        [2, 0],
        [0, 0],
      ],
    });
    renderPad();
    expect(screen.queryByRole('region', { name: 'Turn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Scoring Rules' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Result' })).toBeInTheDocument();
  });

  it('plays the fanfare and bursts confetti when a game is won here, not for one saved over', () => {
    const { container, unmount } = renderPad();
    for (let i = 0; i < 2; i++) press('Fewer turns');
    press('Start');
    more('Cards guessed');
    endTurn();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    endTurn();
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.animate-confetti')).not.toBeNull();
    unmount();
    sounds.playFanfare.mockClear();
    const reloaded = renderPad();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    expect(reloaded.container.querySelector('.animate-confetti')).toBeNull();
  });
});

describe('the score page picks only its own pad', () => {
  const page = (slug: string) =>
    render(
      <CollectionFixture>
        <MemoryRouter initialEntries={[`/score/${slug}`]}>
          <Routes>
            <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );

  it('draws 7 Wonders’ sheet on its own page and on no other', () => {
    const { unmount } = page('7-wonders');
    startPad();
    expect(screen.getByLabelText('Science sets', { selector: 'th' })).toBeInTheDocument();
    unmount();
    page('taboo');
    expect(screen.queryByLabelText('Science sets', { selector: 'th' })).toBeNull();
    expect(screen.getByText('Start', { selector: 'button' })).toBeInTheDocument();
  });
});

describe('a game played in rounds (Monikers)', () => {
  const rules = { ...TEAM_GAMES.taboo, unit: 'cards' as const, phases: ['Say anything', 'One word', 'Charades'] };
  const kind = rules.kinds[0].label;
  const renderRounds = () =>
    render(
      <MemoryRouter>
        <TeamPad game="taboo" rules={rules} />
      </MemoryRouter>,
    );
  const roundDone = () => press('Deck’s done · end the round');

  it('asks for no turns each, and ends after its three rounds rather than after set turns', () => {
    renderRounds();
    expect(screen.queryByRole('button', { name: 'More turns' })).not.toBeInTheDocument();
    press('Start');
    expect(screen.getByText('Round 1 of 3 · Say anything')).toBeInTheDocument();
    // Eight turns are more than three each, and the first round is still on.
    for (let i = 0; i < 8; i++) endTurn();
    expect(screen.getByText('Round 1 of 3 · Say anything')).toBeInTheDocument();
    roundDone();
    expect(screen.getByText('Round 2 of 3 · One word')).toBeInTheDocument();
    roundDone();
    expect(screen.getByText('Round 3 of 3 · Charades')).toBeInTheDocument();
    more(kind, 2);
    roundDone();
    expect(screen.getByRole('region', { name: 'Result' })).toBeInTheDocument();
    // Taking that turn back opens the third round again, and New game forgets the rounds.
    press('Undo last turn');
    expect(screen.getByText('Round 3 of 3 · Charades')).toBeInTheDocument();
    expect(JSON.parse(stored()!)).toMatchObject({ ends: [9, 10] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    press('Start');
    expect(screen.getByText('Round 1 of 3 · Say anything')).toBeInTheDocument();
  });
});
