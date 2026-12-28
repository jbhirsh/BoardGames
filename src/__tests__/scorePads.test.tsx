import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import CategoryPad from '../components/CategoryPad';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import TeamPad from '../components/TeamPad';
import { CollectionFixture } from './helpers/GamesFixture';
import type { GamesData } from '../context/gamesContextValue';
import { SHELF } from './helpers/collection';
import { CATEGORY_GAMES, TEAM_GAMES, type TeamGameId } from './helpers/padRules';
import { startPad } from './helpers/startPad';
import { removeLast } from './helpers/removeLast';

// Pads ask through useConfirm; here window.confirm's spy answers. ConfirmSheet.test.tsx covers the sheet.
vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

// The team pads ask for their own setup and Start in the tests that drive them.
const NAMES_FIRST = /taboo|poetry|caroling|love-letter|analyze-me/;

function renderPage(
  path: string,
  games: Partial<GamesData> = {},
  { start = !NAMES_FIRST.test(path) }: { start?: boolean } = {},
) {
  const result = render(
    <CollectionFixture {...games}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          {/* The team and category pads, handed the rules the pads in code held, as their own tests drive them. */}
          {(Object.keys(TEAM_GAMES) as TeamGameId[]).map((id) => (
            <Route key={id} path={`/pad/${id}`} element={<TeamPad game={id} rules={TEAM_GAMES[id]} />} />
          ))}
          <Route
            path="/pad/analyze-me"
            element={<CategoryPad game="analyze-me" rules={CATEGORY_GAMES['analyze-me']} />}
          />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
  if (start) startPad();
  return result;
}

const click = (name: string | RegExp, within_?: HTMLElement) =>
  fireEvent.click((within_ ? within(within_) : screen).getByRole('button', { name }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('ScoreCalculatorPage picks the pad', () => {
  it("opens a game inside a deck at its own address, under the deck's art", () => {
    renderPage('/score/card-deck/hearts');
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toBeInTheDocument();
    expect(screen.getByText('Hearts')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Card Deck box art' })).toBeInTheDocument();
    expect(document.title).toBe('Hearts score · The Game Room');
  });

  it.each([
    ['/score/card-deck', 'a deck has no pad of its own'],
    ['/score/card-deck/spoons', "a deck's game with no pad"],
    ['/score/card-deck/not-a-game', 'no such game in the deck'],
    ['/score/dominion/intrigue', 'a real add-on with no pad'],
    ['/score/7-wonders/extra', "a pad's game with a part it hasn't"],
  ])('shows the not-found page for %s (%s)', (path) => {
    renderPage(path);
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
  });
});

describe('ScoreCalculatorPage names a pad the games query does not bring', () => {
  const none = { collection: [] };
  it.each([
    ['/score/7-wonders', '7 Wonders'],
    ['/score/ticket-to-ride', 'Ticket to Ride'],
    ['/score/dominion', 'Dominion'],
  ])('calls %s by its own name', (path, name) => {
    renderPage(path, none);
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toBeInTheDocument();
    expect(screen.getByText(name, { selector: 'p, div' })).toBeInTheDocument();
    expect(document.title).toBe(`${name} score · The Game Room`);
  });

  it("names a deck's game by the deck's own list of games, and a game by its row", () => {
    renderPage('/score/card-deck/hearts');
    expect(screen.getByText('Hearts')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Card Deck box art' })).toBeInTheDocument();
  });

  it('names the game from its row when it has no games inside it', () => {
    const deck = SHELF.find((g) => g.slug === 'card-deck')!;
    renderPage('/score/card-deck/hearts', { collection: [{ ...deck, subgames: undefined }] });
    expect(screen.getByText('Card Deck')).toBeInTheDocument();
    expect(document.title).toBe('Card Deck score · The Game Room');
  });

  it("greys the header only while the games query is out and the game isn't in", () => {
    const first = renderPage('/score/dominion', { collection: [], collectionStatus: 'loading' }, { start: false });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    first.unmount();
    const second = renderPage('/score/dominion', { collectionStatus: 'loading' }, { start: false });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    second.unmount();
    renderPage('/score/dominion', { collection: [], collectionStatus: 'loaded' }, { start: false });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

const TABOO = 'gameroom:score:taboo';

describe('the team pad', () => {
  const more = (label: string) => click(`More ${label}`);
  const endTurn = () => fireEvent.click(screen.getByRole('button', { name: /^End (turn|the game)/ }));
  const score = (name: string) =>
    screen.getByLabelText((label) => label.startsWith(`${name}: `) && /^\d+$/.test(label.slice(name.length + 2)));

  it('asks for the teams and the turns each, then plays Taboo to its winner, and a tie one more turn', () => {
    renderPage('/pad/taboo');
    expect(screen.getByLabelText('Team 1 name')).toHaveAttribute('placeholder', 'Team 1');
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    expect(screen.getByRole('heading', { name: 'Owls' })).toBeInTheDocument();
    expect(screen.getByText('Round 1 of 1')).toBeInTheDocument();

    for (let i = 0; i < 3; i++) more('Cards guessed');
    more('Squeaked or skipped');
    expect(screen.getByText('Owls gets')).toBeInTheDocument();
    expect(screen.getByText('Team 2 gets')).toBeInTheDocument();
    endTurn();
    expect(score('Owls')).toHaveTextContent('3');
    expect(score('Team 2')).toHaveTextContent('1');
    expect(screen.getByRole('heading', { name: 'Team 2' })).toBeInTheDocument();

    for (let i = 0; i < 2; i++) more('Cards guessed');
    endTurn();
    // 3 to 3: a tie, so one more turn each.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Tie-break round')).toBeInTheDocument();
    more('Cards guessed');
    endTurn();
    endTurn();
    expect(screen.getByRole('status')).toHaveTextContent('Owls won.by 1 point');
  });

  it('keeps the game over a reload, and New game goes back to the setup', () => {
    const { unmount } = renderPage('/pad/caroling-charades');
    click('Start');
    more('Carols guessed');
    more('Carols guessed');
    endTurn();
    unmount();
    renderPage('/pad/caroling-charades');
    expect(score('Team 2')).toHaveTextContent('0');
    expect(score('Team 1')).toHaveTextContent('2');
    expect(screen.getByText('Round 1 of 3')).toBeInTheDocument();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('');
    expect(screen.getByText('Rounds')).toBeInTheDocument();
  });

  it("scores Poetry's two players on one slate, rates the total, and takes a point off a skip", () => {
    renderPage('/pad/poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    expect(screen.getByLabelText('Player 1 name')).toHaveAttribute('placeholder', 'Player 1');
    expect(screen.getByText('Turns each as Poet')).toBeInTheDocument();
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    for (let i = 0; i < 7; i++) more('3-point phrases');
    more('Skipped');
    expect(screen.getByText('+20')).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End the game' })).toBeInTheDocument();
    expect(score('Player 1')).toHaveTextContent('20');
    more('1-point words');
    fireEvent.click(screen.getByRole('button', { name: 'End the game' }));
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 Is So-So At Make Words');
  });

  it('lets the timer start, pause and reset, and keeps points addable', () => {
    renderPage('/pad/taboo');
    click('Start');
    expect(screen.queryByRole('button', { name: /^Reset the timer/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Start the timer/ }));
    expect(screen.getByRole('button', { name: /^Pause/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Pause/ }));
    expect(screen.getByRole('button', { name: /^Resume the timer/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Reset the timer/ }));
    expect(screen.getByRole('button', { name: /^Start the timer/ })).toHaveTextContent('1:00');
  });

  it("turns the timer amber for its last 10 seconds, then red at time's up", () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    try {
      renderPage('/pad/taboo');
      click('Start');
      fireEvent.click(screen.getByRole('button', { name: /^Start the timer/ }));
      const pill = screen.getByRole('group', { name: 'Timer' });
      expect(pill).toHaveClass('bg-blue-bg');
      act(() => vi.advanceTimersByTime(49_000));
      expect(pill).toHaveClass('bg-blue-bg');
      act(() => vi.advanceTimersByTime(1_000));
      expect(pill).toHaveClass('animate-time-warn', 'bg-warn-bg');
      act(() => vi.advanceTimersByTime(10_000));
      expect(pill).toHaveClass('bg-bad-tint/12');
      expect(pill).not.toHaveClass('animate-time-warn');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows its Scoring Rules closed, with the rulebook pages', () => {
    renderPage('/pad/taboo');
    click('Start');
    expect(screen.getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'false');
    click('Scoring Rules');
    expect(screen.getAllByRole('link', { name: 'Rulebook, p.2' })).toHaveLength(2);
  });

  it('keeps the turns between 1 and 9', () => {
    renderPage('/pad/taboo');
    const turns = () => screen.getByRole('button', { name: 'Fewer turns' }).nextElementSibling;
    while (!screen.getByRole('button', { name: 'Fewer turns' }).hasAttribute('disabled')) click('Fewer turns');
    expect(turns()).toHaveTextContent('1');
    while (!screen.getByRole('button', { name: 'More turns' }).hasAttribute('disabled')) click('More turns');
    expect(turns()).toHaveTextContent('9');
    expect(screen.getByRole('button', { name: 'More turns' })).toBeDisabled();
  });

  it('keeps a count between 0 and 99', () => {
    renderPage('/pad/taboo');
    click('Start');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeDisabled();
    more('Cards guessed');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeEnabled();
    click('Fewer Cards guessed');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeDisabled();
    // From a saved 97, as 99 taps are slow.
    const saved = JSON.parse(localStorage.getItem(TABOO)!) as { draft: number[] };
    cleanup();
    localStorage.setItem(TABOO, JSON.stringify({ ...saved, draft: saved.draft.map((n, i) => (i === 0 ? 97 : n)) }));
    renderPage('/pad/taboo');
    more('Cards guessed');
    expect(screen.getByRole('button', { name: 'More Cards guessed' })).toBeEnabled();
    more('Cards guessed');
    expect(screen.getByRole('button', { name: 'More Cards guessed' })).toBeDisabled();
    expect(screen.getByText('+99')).toBeInTheDocument();
  });

  it("names the team that plays next, and the other team in a squeak's note and line", () => {
    renderPage('/pad/taboo');
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    fireEvent.change(screen.getByLabelText('Team 2 name'), { target: { value: 'Cats' } });
    click('Start');
    expect(screen.getByRole('button', { name: 'End turn · Cats is next' })).toBeInTheDocument();
    expect(screen.getByText('1 point to Cats each')).toBeInTheDocument();
    more('Squeaked or skipped');
    expect(screen.getByText('Cats gets')).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End turn · Owls is next' })).toBeInTheDocument();
    expect(screen.getByText('1 point to Owls each')).toBeInTheDocument();
  });

  it('takes New game back to the setup with the names and turns kept', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage('/pad/taboo');
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    click('Fewer turns');
    click('Start');
    more('Cards guessed');
    endTurn();
    click('New game');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('Owls');
    click('Start');
    expect(screen.getByText('Round 1 of 2')).toBeInTheDocument();
    expect(score('Owls')).toHaveTextContent('0');
  });

  it('takes the last turn back, even a game-ending one, with its counts to change again', () => {
    renderPage('/pad/taboo');
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    expect(screen.queryByRole('button', { name: 'Undo last turn' })).not.toBeInTheDocument();
    more('Cards guessed');
    more('Cards guessed');
    endTurn();
    endTurn();
    expect(screen.getByRole('status')).toBeInTheDocument();
    click('Undo last turn');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Team 2' })).toBeInTheDocument();
    expect(score('Owls')).toHaveTextContent('2');
    click('Undo last turn');
    expect(screen.getByRole('heading', { name: 'Owls' })).toBeInTheDocument();
    expect(screen.getByText('Owls gets')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo last turn' })).not.toBeInTheDocument();
  });

  it('asks before New game once a turn is scored, even when the game is over', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage('/pad/taboo');
    click('Start');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
    click('Start');
    more('Cards guessed');
    endTurn();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(score('Team 2')).toHaveTextContent('0');
    expect(score('Team 1')).toHaveTextContent('1');
    // A finished game asks too: its result is cleared as well.
    endTurn();
    for (let i = 0; i < 4; i++) endTurn();
    expect(screen.getByRole('status')).toBeInTheDocument();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toBeInTheDocument();
    confirm.mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
  });

  it("shows a two-player turn's skips as a minus, and a team's single point in the singular", () => {
    renderPage('/pad/poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    click('Start');
    expect(screen.getByText('+0')).toBeInTheDocument();
    more('Skipped');
    expect(screen.getByText('\u22121')).toBeInTheDocument();
    expect(screen.queryByText(/gets$/)).not.toBeInTheDocument();
  });

  it("asks Poetry's teams for turns each, and its two players for turns each as Poet", () => {
    renderPage('/pad/poetry-for-neanderthals');
    expect(screen.queryByText('Turns each as Poet')).not.toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Two players' });
    fireEvent.click(toggle);
    expect(screen.getByText('Turns each as Poet')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByText('Turns each as Poet')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
  });

  it('starts fresh from anything it did not save itself', () => {
    localStorage.setItem('gameroom:score:taboo', JSON.stringify({ names: ['A', 'B'], turns: 3, log: [[1]] }));
    renderPage('/pad/taboo');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('');
  });
});

describe('the Analyze Me category pad', () => {
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const chip = (player: string, category: string) => screen.getByRole('button', { name: `${player}: ${category}` });
  const typeNames = (names: string[]) =>
    names.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Player ${i + 1} name`), { target: { value: n } }));
  const start = (path = '/pad/analyze-me') => {
    localStorage.clear();
    renderPage(path, {}, { start: false });
    typeNames(['Ana', 'Ben', 'Cy']);
    click('Start');
  };

  it('asks for three players to start, adds up to eight and takes one away', () => {
    localStorage.clear();
    renderPage('/pad/analyze-me', {}, { start: false });
    expect(screen.getByLabelText('Player 3 name')).toBeInTheDocument();
    expect(screen.queryByLabelText('Player 4 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    for (let n = 4; n <= 8; n++) click('Add player');
    expect(screen.getByLabelText('Player 8 name')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    removeLast();
    expect(screen.queryByLabelText('Player 8 name')).not.toBeInTheDocument();
  });

  it('marks a card a category, takes it off with another tap, and ends when a player has all four', () => {
    start();
    const ana = () => screen.getByRole('group', { name: /^Ana has/ });
    expect(ana()).toHaveAccessibleName('Ana has 0 of 4 categories');
    for (const c of ['Play', 'Work', 'Social']) click(`Ana: ${c}`);
    expect(ana()).toHaveAccessibleName('Ana has 3 of 4 categories');
    click('Ana: Work');
    expect(chip('Ana', 'Work')).toHaveAttribute('aria-pressed', 'false');
    click('Ana: Work');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    click('Ana: Private');
    expect(screen.getByRole('status')).toHaveTextContent('Ana wins.A card from every category');
    // The rules go once it is won, and the others can still be put right.
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).not.toBeInTheDocument();
    click('Ben: Play');
    expect(screen.getByRole('group', { name: /^Ben has/ })).toHaveAccessibleName('Ben has 1 of 4 categories');
  });

  it('shows the scoring rule for the players set, with the numbers in blue, before and after Start', () => {
    localStorage.clear();
    renderPage('/pad/analyze-me', {}, { start: false });
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    open();
    expect(screen.getByText(/guess every answer right/)).toHaveTextContent(
      'With 3 players, guess every answer right to win the card',
    );
    expect(screen.getByText('3', { selector: 'b' })).toHaveClass('text-blue');
    for (let n = 4; n <= 6; n++) click('Add player');
    expect(screen.getByText(/guess at least/)).toHaveTextContent(
      'With 6 players, guess at least 3 right to win the card',
    );
    click('Add player');
    expect(screen.getByText(/guess at least/)).toHaveTextContent(
      'With 7 players, guess at least 4 right to win the card',
    );
    click('Start');
    expect(screen.getByRole('link', { name: 'Rulebook, p.4' })).toBeInTheDocument();
    expect(screen.queryByText(/guess every answer/)).not.toBeInTheDocument();
  });

  it('keeps the game over a reload, and New game clears the cards but not the players', () => {
    start();
    click('Cy: Social');
    cleanup();
    renderPage('/pad/analyze-me', {}, { start: false });
    expect(screen.getByRole('group', { name: /^Cy has/ })).toHaveAccessibleName('Cy has 1 of 4 categories');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    click('New game');
    click('Start');
    expect(screen.getByRole('group', { name: /^Cy has/ })).toHaveAccessibleName('Cy has 0 of 4 categories');
    expect(chip('Ana', 'Play')).toBeInTheDocument();
  });

  it('starts fresh from anything the pad could not have written', () => {
    localStorage.setItem(
      'gameroom:score:analyze-me',
      JSON.stringify({ names: ['A', 'B', 'C'], won: [[true], [], []], saved: true }),
    );
    renderPage('/pad/analyze-me', {}, { start: false });
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    localStorage.setItem('gameroom:score:analyze-me', '7');
    cleanup();
    renderPage('/pad/analyze-me', {}, { start: false });
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
  });
});
