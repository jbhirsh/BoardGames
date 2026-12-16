import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { readCards } from '../data/gameCards';
import { CollectionFixture } from './helpers/GamesFixture';
import { showResults } from './helpers/startPad';

// The Score Calculators drawn from a game's approved cards (#517), through the page as a visitor opens it.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const SRC = { book: 1, page: 3, quote: 'first to 15 points wins the game' };
const calculator = (body: object, scoring = true, gameId = 'azul') =>
  readCards([
    { gameId, kind: 'calculator', body: JSON.stringify(body) },
    ...(scoring
      ? [
          {
            gameId,
            kind: 'scoring',
            body: JSON.stringify({ rules: [{ id: 'end', text: 'First to **15** wins', end: true, ...SRC }] }),
          },
        ]
      : []),
  ]);

function renderCard(cards: ReturnType<typeof calculator>, at = '/score/azul') {
  return render(
    <CollectionFixture cards={cards}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
}
const field = (name: string | RegExp) => screen.getByRole('spinbutton', { name });
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('a scoreboard from a stored card', () => {
  const board = {
    type: 'scoreboard',
    targetByCount: null,
    tokens: null,
    target: 10,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    source: SRC,
  };

  it('asks only for names, then Start, with the rules under them', () => {
    renderCard(calculator(board));
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('adds rounds into totals and names the winner at the target', () => {
    renderCard(calculator(board));
    press('Start');
    type('Player 1', '4');
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeDisabled();
    type('Player 2', '3');
    press('Add round 1');
    type('Player 1', '7');
    type('Player 2', '2');
    press('Add round 2');
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('row').at(-1)).toHaveTextContent('Total115');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.');
    expect(screen.queryByRole('button', { name: /^Add round/ })).not.toBeInTheDocument();
  });

  it('takes a round back, and offers a minus only where the card allows below zero', () => {
    renderCard(calculator({ ...board, negatives: true }));
    press('Start');
    expect(screen.getAllByRole('button', { name: /Switch .* sign/ })).toHaveLength(2);
    type('Player 1', '4');
    type('Player 2', '3');
    press('Add round 1');
    press('Undo last round');
    expect(field('Player 1')).toHaveValue(4);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('has no minus on a card that does not allow it', () => {
    renderCard(calculator(board));
    press('Start');
    expect(screen.queryByRole('button', { name: /Switch .* sign/ })).not.toBeInTheDocument();
  });
});

describe('a score sheet from a stored card', () => {
  const sheet = {
    type: 'sheet',
    direction: 'high',
    categories: [
      { id: 'birds', label: 'Birds', rate: null, held: null, ...SRC },
      { id: 'food', label: 'Unused food', rate: { count: 2, points: 1 }, held: null, ...SRC },
    ],
  };

  it('works a rate out in a locked box and totals the categories', () => {
    renderCard(calculator(sheet));
    press('Start');
    type('Birds', '34');
    type('Unused food', '5');
    expect(screen.getByRole('img', { name: 'Unused food points: 2 pts, worked out' })).toBeInTheDocument();
    expect(screen.getByText('2 unused food = 1 pt')).toBeInTheDocument();
    expect(screen.getByText('36 pts')).toBeInTheDocument();
    // A locked box is no field to type in.
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
  });

  const second = () => fireEvent.click(within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button')[1]);
  const results = () => screen.getByRole('region', { name: 'Results' });

  it('shows each player a place and a row for each category, the highest total first', () => {
    renderCard(calculator(sheet));
    press('Start');
    type('Birds', '10');
    second();
    type('Birds', '20');
    type('Unused food', '4');
    showResults();
    expect(results()).toHaveTextContent('1st');
    expect(results()).toHaveTextContent('2nd');
    expect(within(results()).getAllByRole('row').length).toBeGreaterThanOrEqual(3);
    expect(results()).toHaveTextContent('22');
  });

  it('puts the lowest total first on a sheet where fewer points win', () => {
    renderCard(calculator({ ...sheet, direction: 'low' }));
    press('Start');
    type('Birds', '10');
    second();
    type('Birds', '20');
    showResults();
    const rows = within(results()).getAllByRole('row');
    expect(rows.some((row) => row.textContent?.includes('1st'))).toBe(true);
    expect(results().textContent!.indexOf('1st')).toBeLessThan(results().textContent!.indexOf('2nd'));
  });

  it('shows no places before anything is scored', () => {
    renderCard(calculator(sheet));
    press('Start');
    showResults();
    expect(results()).not.toHaveTextContent('1st');
  });

  it('starts over when the saved game is not a list of players with text boxes', () => {
    localStorage.setItem(
      'gameroom:score:card:azul',
      JSON.stringify({ players: [{ id: 1, name: 'A', values: { birds: 7 } }], active: 0 }),
    );
    renderCard(calculator(sheet));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('a calculator that is a note, not a pad', () => {
  it('says why there is none, with the rules, on the game’s score address', () => {
    renderCard(calculator({ type: 'none', why: 'A co-op: you win or lose together.', source: null }));
    expect(screen.queryByRole('heading', { name: 'No score calculator' })).not.toBeInTheDocument();
    expect(screen.getByText('A co-op: you win or lose together.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('says what a custom calculator needs, with a link to open an issue for it', () => {
    renderCard(calculator({ type: 'needs-custom', reason: 'Sets are scored each round.', source: SRC }));
    expect(screen.getByText('Sets are scored each round.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open issue/ });
    expect(link.getAttribute('href')).toContain('https://github.com/jbhirsh/BoardGames/issues/new?');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('is not found for a game with no card at all', () => {
    renderCard(calculator({ type: 'none', why: 'No score.', source: null }, false), '/score/risk');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
  });
});

describe('a teams pad from a stored card', () => {
  const teams = {
    type: 'teams',
    unit: 'points',
    turns: 3,
    turnsLabel: 'Turns each',
    kinds: [
      {
        id: 'points',
        label: 'Points',
        note: '1 point each',
        points: 1,
        to: 'self',
        book: null,
        page: null,
        quote: null,
      },
    ],
    names: null,
    bands: null,
    twoPlayer: null,
    target: null,
    turnSeconds: 90,
    source: SRC,
  };

  it('is the team pad on the card’s own turn, with the card’s rules', () => {
    renderCard(calculator(teams));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getByText('Turns each')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('opens for a game that is no longer in the collection, under its slug', () => {
    renderCard(calculator(teams, true, 'gone-game'), '/score/gone-game');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('what a stored card leaves to the page', () => {
  const board = {
    type: 'scoreboard',
    targetByCount: null,
    tokens: null,
    target: 10,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    source: SRC,
  };

  it('has no Scoring Rules to show when the game has no scoring card', () => {
    renderCard(calculator(board, false));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).not.toBeInTheDocument();
  });

  it('shows a game written in code only its own pad, whatever cards are stored for it', () => {
    renderCard(calculator(board, true, '7-wonders'), '/score/7-wonders');
    expect(screen.getAllByRole('button', { name: 'Start' })).toHaveLength(1);
  });

  it('shows a game written in code none of the note a stored card would give it', () => {
    renderCard(
      calculator({ type: 'needs-custom', reason: 'Sets are scored each round.', source: SRC }, true, '7-wonders'),
      '/score/7-wonders',
    );
    expect(screen.queryByText('Sets are scored each round.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
  });

  it('waits for the collection, with no cards yet, and opens no pad', () => {
    render(
      <CollectionFixture collectionStatus="loading" cards={undefined}>
        <MemoryRouter initialEntries={['/score/azul']}>
          <Routes>
            <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No score calculator' })).not.toBeInTheDocument();
  });
});

describe('the page of a stored card, named for its game', () => {
  const board = {
    type: 'scoreboard',
    targetByCount: null,
    tokens: null,
    target: 10,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    source: SRC,
  };
  const issue = () => new URL(screen.getByRole('link', { name: /Open issue/ }).getAttribute('href') ?? '');

  it('is headed by the game’s name', () => {
    renderCard(calculator(board));
    expect(screen.getByText('Azul')).toBeInTheDocument();
  });

  it('asks for an issue in the game’s name, or its slug when the collection no longer has it', () => {
    const custom = { type: 'needs-custom', reason: 'Sets are scored each round.', source: SRC };
    const { unmount } = renderCard(calculator(custom));
    expect(issue().searchParams.get('title')).toBe('Azul: Custom Score Calculator');
    unmount();
    renderCard(calculator(custom, true, 'gone-game'), '/score/gone-game');
    expect(issue().searchParams.get('title')).toBe('gone-game: Custom Score Calculator');
  });

  it('still opens the pad written in code for a category game', () => {
    renderCard(calculator(board, true, 'analyze-me'), '/score/analyze-me');
    expect(screen.getAllByRole('button', { name: 'Start' })).toHaveLength(1);
    expect(screen.getByText(/Question Card/)).toBeInTheDocument();
  });
});

describe('the new calculator types from a stored card (#575)', () => {
  const setup = {
    counts: [2, 3, 4, 5],
    levels: false,
    lines: [{ id: 'a', text: ['Deal.'], counts: null, level: null, starts: false, ...SRC }],
  };
  const withSetup = (body: object) =>
    readCards([
      { gameId: 'azul', kind: 'setup', body: JSON.stringify(setup) },
      { gameId: 'azul', kind: 'calculator', body: JSON.stringify(body) },
    ]);
  const board = {
    type: 'scoreboard',
    target: 10,
    targetByCount: null,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    tokens: null,
    source: SRC,
  };

  it('seats the scoreboard from the setup card’s count, kept within the card’s seats', () => {
    localStorage.setItem('gameroom:setup:azul:players', '4');
    renderCard(withSetup(board));
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
  });

  it('starts with the fewest when the setup card has no count saved', () => {
    renderCard(withSetup(board));
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });

  it('draws Love Letter’s hearts for a scoreboard with the hearts look', () => {
    renderCard(
      withSetup({
        ...board,
        target: null,
        tokens: 'heart',
        targetByCount: [2, 3, 4, 5].map((players) => ({ players, target: 7 - players })),
      }),
    );
    press('Start');
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 5 tokens' })).toBeInTheDocument();
  });

  it('plays a categories card as Analyze Me’s pad does', () => {
    localStorage.setItem('gameroom:setup:azul:players', '9');
    renderCard(
      withSetup({ type: 'categories', categories: ['Play', 'Work'], minPlayers: 3, maxPlayers: 5, source: SRC }),
    );
    // 9 is past the card’s five seats.
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    press('Start');
    expect(screen.getAllByRole('button', { name: /^Player 1: / })).toHaveLength(2);
  });

  it('plays a hands card', () => {
    renderCard(
      withSetup({
        type: 'hands',
        sides: ['Reds', 'Blues'],
        seats: null,
        inputs: [{ id: 'won', kind: 'pick', label: 'Who won the hand?', per: 'hand', min: 0, max: 1 }],
        rules: [
          {
            id: 'win',
            for: 'hand',
            when: [],
            give: [{ to: { pick: 'won' }, points: 1 }],
            counters: [],
            book: null,
            page: null,
            quote: null,
          },
        ],
        counters: [],
        target: 2,
        rounds: null,
        direction: 'high',
        source: SRC,
      }),
    );
    press('Reds');
    press('Add hand 1');
    expect(screen.getByRole('table')).toHaveTextContent('Reds');
  });
});
