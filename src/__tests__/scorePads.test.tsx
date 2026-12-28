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
import { startPad, showResults } from './helpers/startPad';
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

const box = (name: string | RegExp) => screen.getByRole('spinbutton', { name });
const type = (name: string | RegExp, value: string) => fireEvent.change(box(name), { target: { value } });
const click = (name: string | RegExp, within_?: HTMLElement) =>
  fireEvent.click((within_ ? within(within_) : screen).getByRole('button', { name }));
const group = (name: string) => screen.getByRole('group', { name });
const sheetRow = (name: string) =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .find((r) => within(r).queryByRole('rowheader', { name }))!;
const cells = (name: string) =>
  within(sheetRow(name))
    .getAllByRole('cell')
    .map((c) => c.textContent);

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
    const first = renderPage('/score/dominion', { collection: [], collectionStatus: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    first.unmount();
    const second = renderPage('/score/dominion', { collectionStatus: 'loading' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    second.unmount();
    renderPage('/score/dominion', { collection: [], collectionStatus: 'loaded' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Ticket to Ride', () => {
  it('turns routes by length into points, adds tickets made, takes off tickets missed', () => {
    renderPage('/score/ticket-to-ride');
    type(/3-train routes/, '2');
    type(/6-train routes/, '1');
    expect(screen.getByText('= 23 points', { selector: 'span' })).toBeInTheDocument();
    click('+ Add ticket');
    type('Ticket 1 points', '12');
    click('+ Add ticket');
    type('Ticket 2 points', '8');
    click('Missed', group('Ticket 2'));
    expect(screen.getByText('27 points')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Continuous Path/ }));
    expect(screen.getByText('37 points')).toBeInTheDocument();
    click('Remove ticket 2');
    expect(screen.getByText('45 points')).toBeInTheDocument();
  });

  it('asks for each ticket until one is added, and presses Made or Missed for each', () => {
    renderPage('/score/ticket-to-ride');
    const hint = 'Add each ticket you kept, with the points printed on it.';
    expect(screen.getByText(hint)).toBeInTheDocument();
    click('+ Add ticket');
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    const made = within(group('Ticket 1')).getByRole('button', { name: 'Made' });
    const missed = within(group('Ticket 1')).getByRole('button', { name: 'Missed' });
    expect(made).toHaveAttribute('aria-pressed', 'true');
    expect(missed).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(missed);
    expect(made).toHaveAttribute('aria-pressed', 'false');
    expect(missed).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(made);
    expect(made).toHaveAttribute('aria-pressed', 'true');
    expect(missed).toHaveAttribute('aria-pressed', 'false');
  });

  it("names a box's unit in the singular for one", () => {
    renderPage('/score/ticket-to-ride');
    type(/1-train route\b/, '1');
    expect(document.getElementById('sc-route-1-unit')).toHaveTextContent('route');
    expect(document.getElementById('sc-route-1-unit')).not.toHaveTextContent('routes');
  });

  it("scores Europe's 8-train routes and stations, and its own bonus", () => {
    const { unmount } = renderPage('/score/ticket-to-ride');
    expect(screen.queryByRole('spinbutton', { name: /8-train/ })).not.toBeInTheDocument();
    unmount();
    renderPage('/score/ticket-to-ride?map=europe');
    expect(screen.queryByRole('spinbutton', { name: /5-train/ })).not.toBeInTheDocument();
    type(/8-train/, '1');
    type(/Stations kept/, '7');
    expect(box(/Stations kept/)).toHaveValue(3);
    expect(screen.getByText('33 points')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /European Express/ })).toBeInTheDocument();
  });

  it("links the rule chips to the map's own rulebook", () => {
    const { unmount } = renderPage('/score/ticket-to-ride');
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    const us = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(us.length).toBeGreaterThan(0);
    us.forEach((h) => expect(h).not.toContain('europe'));
    unmount();
    renderPage('/score/ticket-to-ride?map=europe');
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    const eu = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(eu.length).toBeGreaterThan(0);
    eu.forEach((h) => expect(h).toContain('europe'));
  });

  /** Europe's two players as the pad saves them. */
  const europeans = () => {
    const none = Object.fromEntries([1, 2, 3, 4, 5, 6, 8].map((l) => [l, '']));
    return [
      {
        name: 'Player 1',
        routes: { ...none, 4: '1' },
        tickets: [{ points: '5', made: true }],
        longest: false,
        // Player 1 never touched their stations: all three kept.
        stations: '3',
      },
      {
        name: 'Player 2',
        routes: { ...none, 6: '1' },
        tickets: [{ points: '3', made: false }],
        longest: false,
        stations: '1',
      },
    ];
  };

  it("plays Europe's map from ?map=europe, and saves the table", () => {
    renderPage('/score/ticket-to-ride?map=europe');
    type(/4-train/, '1');
    click('+ Add ticket');
    type('Ticket 1 points', '5');
    click('Next: Player 2');
    type(/6-train/, '1');
    click('+ Add ticket');
    type('Ticket 1 points', '3');
    click('Missed', group('Ticket 1'));
    type(/Stations kept/, '1');
    const saved: unknown = JSON.parse(localStorage.getItem('gameroom:score:ticket-to-ride')!);
    const players = europeans().map((player) => ({ id: expect.any(Number) as number, ...player }));
    expect(saved).toEqual({ players, active: 1, started: true });
  });

  it("reopens Europe's table, and ranks it with the rulebook's tie-breaks", () => {
    const players = europeans().map((player, id) => ({ id, ...player }));
    localStorage.setItem('gameroom:score:ticket-to-ride', JSON.stringify({ players, active: 1, started: true }));
    renderPage('/score/ticket-to-ride?map=europe');
    expect(box(/Stations kept/)).toBeInTheDocument();
    showResults();
    expect(cells('Routes')).toEqual(['7', '15']);
    expect(cells('Tickets missed')).toEqual(['0', '−3']);
    expect(cells('Stations')).toEqual(['12', '4']);
    expect(cells('Total')).toEqual(['24', '16']);
    expect(cells('Place')).toEqual(['1st', '2nd']);
  });

  it('says how a tie on points was broken', () => {
    renderPage('/score/ticket-to-ride');
    click('+ Add ticket');
    type('Ticket 1 points', '4');
    click('Next: Player 2');
    type(/3-train/, '1');
    showResults();
    expect(
      screen.getByText('Player 1 and Player 2 tie on 4 points, broken on tickets completed: Player 1 1, Player 2 0.'),
    ).toBeInTheDocument();
    expect(cells('Place')).toEqual(['1st', '2nd']);
  });

  it("marks nobody before anyone has scored, Europe's kept stations aside", () => {
    renderPage('/score/ticket-to-ride?map=europe');
    expect(box(/Stations kept/)).toHaveValue(3);
    expect(screen.getByText('12 points')).toBeInTheDocument();
    showResults();
    expect(cells('Place')).toEqual(['–', '–']);
  });

  it("starts fresh when a saved player isn't one it wrote", () => {
    localStorage.setItem(
      'gameroom:score:ticket-to-ride',
      JSON.stringify({
        players: [
          { id: 0, name: 'Ann', routes: {}, tickets: [], longest: false, stations: '' },
          { id: 1, name: 'Bo' },
        ],
        active: 0,
      }),
    );
    renderPage('/score/ticket-to-ride');
    expect(screen.queryByRole('button', { name: /^Ann / })).not.toBeInTheDocument();
  });
});

describe('Ticket to Ride, the details', () => {
  const TTR = 'gameroom:score:ticket-to-ride';
  const routesOf = (over: Record<string, unknown> = {}) => ({
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 8].map((l) => [String(l), ''])),
    ...over,
  });
  const ttrPlayer = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    id,
    name,
    routes: routesOf(),
    tickets: [],
    longest: false,
    stations: '3',
    ...over,
  });
  const text = (id: string) => document.getElementById(id)!.textContent;
  const tabs = () =>
    within(screen.getByRole('list', { name: 'Players' }))
      .getAllByRole('button')
      .map((b) => b.querySelector('span span')!.textContent)
      .sort();
  const columns = () =>
    within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .slice(1)
      .map((h) => [h.textContent, h.classList.contains('sc-win')]);
  const rowNames = () =>
    within(screen.getByRole('table'))
      .getAllByRole('rowheader')
      .map((h) => h.textContent);
  const confirmSpy = () => vi.spyOn(window, 'confirm').mockReturnValue(false);

  it('loads a saved game it wrote, tickets and all', () => {
    localStorage.setItem(
      TTR,
      JSON.stringify({
        players: [
          ttrPlayer(0, 'Ann', { routes: routesOf({ '3': '2' }), tickets: [{ points: '5', made: false }] }),
          ttrPlayer(1, 'Bo'),
        ],
        active: 0,
      }),
    );
    renderPage('/score/ticket-to-ride');
    expect(screen.getByRole('button', { name: /^Ann / })).toBeInTheDocument();
    expect(box(/3-train/)).toHaveValue(2);
    expect(box('Ticket 1 points')).toHaveValue(5);
    expect(screen.getByText('3 points')).toBeInTheDocument();
  });

  it.each([
    ['routes that are not an object', { routes: 'many' }],
    ['routes that are a text of digits', { routes: '012345678' }],
    ['no routes', { routes: null }],
    ['routes without every length', { routes: { 1: '', 2: '' } }],
    ['a route count that is not a number', { routes: routesOf({ '4': 'lots' }) }],
    ['tickets that are not a list', { tickets: {} }],
    ['a ticket that is a number', { tickets: [5] }],
    ['a ticket that is null', { tickets: [null] }],
    ['a ticket with points that are not a number', { tickets: [{ points: 'x', made: true }] }],
    ['a ticket that is not made or missed', { tickets: [{ points: '5', made: 'yes' }] }],
    [
      'a good ticket then a bad one',
      {
        tickets: [
          { points: '5', made: true },
          { points: 'x', made: true },
        ],
      },
    ],
    ['a longest path that is not yes or no', { longest: 'yes' }],
    ['stations that are not a number', { stations: 'three' }],
  ])('starts fresh from a saved player with %s', (_what, over) => {
    localStorage.setItem(TTR, JSON.stringify({ players: [ttrPlayer(0, 'Ann'), ttrPlayer(1, 'Bo', over)], active: 0 }));
    renderPage('/score/ticket-to-ride');
    expect(tabs()).toEqual(['Player 1', 'Player 2']);
  });

  it('keeps one good route length among missing ones from loading', () => {
    localStorage.setItem(
      TTR,
      JSON.stringify({ players: [ttrPlayer(0, 'Ann'), ttrPlayer(1, 'Bo', { routes: { 1: '' } })], active: 0 }),
    );
    renderPage('/score/ticket-to-ride');
    expect(tabs()).toEqual(['Player 1', 'Player 2']);
  });

  it('writes a point in the singular, for a gain or a loss of one', () => {
    renderPage('/score/ticket-to-ride');
    expect(text('sc-route-1-worth')).toBe('1 point each');
    expect(text('sc-route-2-worth')).toBe('2 points each');
    type(/1-train route\b/, '1');
    expect(text('sc-route-1-pts')).toBe('= 1 point');
    expect(screen.getByRole('group', { name: 'Routes = 1 point' })).toBeInTheDocument();
    click('+ Add ticket');
    type('Ticket 1 points', '1');
    click('Missed', group('Ticket 1'));
    expect(screen.getByRole('group', { name: 'Destination tickets = -1 point' })).toBeInTheDocument();
  });

  it("sets each route's unit and points by the count and the table", () => {
    renderPage('/score/ticket-to-ride');
    type(/3-train routes/, '2');
    expect(text('sc-route-3-unit')).toBe('routes');
    expect(text('sc-route-3-pts')).toBe('= 8 points');
    expect(text('sc-route-3-worth')).toBe('4 points each');
    type(/3-train routes/, '1');
    expect(text('sc-route-3-unit')).toBe('route');
    expect(text('sc-route-3-pts')).toBe('= 4 points');
  });

  it("totals the tickets made less the tickets missed in the group's heading", () => {
    renderPage('/score/ticket-to-ride');
    click('+ Add ticket');
    type('Ticket 1 points', '5');
    click('+ Add ticket');
    type('Ticket 2 points', '3');
    click('Missed', group('Ticket 2'));
    expect(screen.getByRole('group', { name: 'Destination tickets = 2 points' })).toBeInTheDocument();
  });

  it('holds routes, tickets and stations to 0 and their most, with no minus', () => {
    renderPage('/score/ticket-to-ride');
    type(/3-train routes/, '-5');
    expect(box(/3-train routes/)).toHaveValue(0);
    type(/3-train routes/, '500');
    expect(box(/3-train routes/)).toHaveValue(99);
    click('+ Add ticket');
    type('Ticket 1 points', '-5');
    expect(box('Ticket 1 points')).toHaveValue(0);
    type('Ticket 1 points', '500');
    expect(box('Ticket 1 points')).toHaveValue(99);
  });

  it('holds stations kept to 0 and their most, with no minus', () => {
    renderPage('/score/ticket-to-ride?map=europe');
    type(/Stations kept/, '-1');
    expect(box(/Stations kept/)).toHaveValue(0);
  });

  it('has the stations box on the European map only', () => {
    renderPage('/score/ticket-to-ride');
    expect(screen.queryByRole('spinbutton', { name: /Stations kept/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /European Express/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Longest Continuous Path/ })).toBeInTheDocument();
  });

  it.each([
    ['routes of one length', () => type(/3-train routes/, '1')],
    ['a ticket with points', () => (click('+ Add ticket'), type('Ticket 1 points', '2'))],
    ['the longest path', () => fireEvent.click(screen.getByRole('checkbox', { name: /Longest Continuous Path/ }))],
  ])('asks before a new game once there are %s', (_what, score) => {
    const confirm = confirmSpy();
    renderPage('/score/ticket-to-ride');
    score();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('asks before a new game once there are fewer stations kept', () => {
    const confirm = confirmSpy();
    renderPage('/score/ticket-to-ride?map=europe');
    type(/Stations kept/, '2');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('starts a new game without asking with an empty ticket, or every station kept', () => {
    const confirm = confirmSpy();
    renderPage('/score/ticket-to-ride?map=europe');
    click('+ Add ticket');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('names the rows of the sheet for the map, the longest path as the map calls it', () => {
    const { unmount } = renderPage('/score/ticket-to-ride');
    showResults();
    expect(rowNames()).toEqual([
      'Routes',
      'Tickets completed',
      'Tickets missed',
      'Longest Continuous Path',
      'Total',
      'Place',
    ]);
    unmount();
    renderPage('/score/ticket-to-ride?map=europe');
    showResults();
    expect(rowNames()).toEqual([
      'Routes',
      'Tickets completed',
      'Tickets missed',
      'European Express',
      'Stations',
      'Total',
      'Place',
    ]);
  });

  it('places and marks a lone scorer, and nobody who has not scored', () => {
    renderPage('/score/ticket-to-ride');
    type(/3-train routes/, '1');
    showResults();
    expect(cells('Place')).toEqual(['1st', '2nd']);
    expect(columns()).toEqual([
      ['Player 1', true],
      ['Player 2', false],
    ]);
    expect(screen.queryByText(/^Player .* tie on/)).not.toBeInTheDocument();
  });

  it('marks neither player of a tie, nor anyone before a score', () => {
    renderPage('/score/ticket-to-ride');
    showResults();
    expect(columns()).toEqual([
      ['Player 1', false],
      ['Player 2', false],
    ]);
    expect(cells('Place')).toEqual(['–', '–']);
  });

  it('says how a tie is settled, on the map played', () => {
    const rule = (re: RegExp) => screen.getByText(re, { selector: 'li > :first-child' }).textContent;
    const { unmount } = renderPage('/score/ticket-to-ride');
    showResults();
    expect(rule(/^If players tie for the most points/)).toContain('completed the most Destination Tickets');
    unmount();
    renderPage('/score/ticket-to-ride?map=europe');
    showResults();
    expect(rule(/^Still tied on completed Destination Tickets/)).toContain('fewest Stations');
  });

  it('opens on the map asked for, over the version saved', () => {
    renderPage('/score/ticket-to-ride?map=europe');
    expect(box(/Stations kept/)).toBeInTheDocument();
  });
});

describe('Dominion', () => {
  it('counts the base cards, and the Kingdom cards only once picked', () => {
    const { unmount } = renderPage('/score/dominion');
    type(/Provinces/, '4');
    type(/Duchies/, '3');
    type(/Curses/, '2');
    expect(screen.getByText('31 VP')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /Duke/ })).not.toBeInTheDocument();
    unmount();
    localStorage.setItem('gameroom:score:dominion:deal', '["Duke"]');
    renderPage('/score/dominion');
    type(/Duke/, '2');
    expect(screen.getByText('37 VP')).toBeInTheDocument();
    cleanup();
    localStorage.setItem('gameroom:score:dominion:deal', '["Duke","Gardens"]');
    renderPage('/score/dominion');
    type(/^Gardens/, '1');
    type(/Cards in your deck/, '42');
    expect(screen.getByText('41 VP')).toBeInTheDocument();
    // Unpicked, a card scores nothing again, though its count stays.
    cleanup();
    localStorage.setItem('gameroom:score:dominion:deal', '["Gardens"]');
    renderPage('/score/dominion');
    expect(screen.getByText('35 VP')).toBeInTheDocument();
  });

  it('lists the picked Kingdom cards on the sheet, and says how a tie is settled', () => {
    localStorage.setItem('gameroom:score:dominion:deal', '["Nobles"]');
    renderPage('/score/dominion');
    type(/Nobles/, '1');
    click('Next: Player 2');
    type(/Estates/, '2');
    click('See results');
    expect(cells('Nobles')).toEqual(['2', '0']);
    expect(cells('Curses')).toEqual(['0', '0']);
    expect(screen.queryByRole('rowheader', { name: 'Mill' })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Player 1 and Player 2 tie on 2 VP, so they share 1st place, unless one of them had fewer turns.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^A tie for most victory points is won by a tied player who had fewer turns/),
    ).toBeInTheDocument();
  });

  it('clears the Kingdom with the scores on New game', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem('gameroom:score:dominion:deal', '["Mill"]');
    renderPage('/score/dominion');
    type(/Mill/, '3');
    click('New game');
    expect(screen.queryByRole('spinbutton', { name: /Mill/ })).not.toBeInTheDocument();
    click('Start');
    expect(screen.getByText('0 VP')).toBeInTheDocument();
  });

  it("keeps the Kingdom across a reload, but not a list holding a card it doesn't know", () => {
    localStorage.setItem('gameroom:score:dominion:deal', '["Nobles"]');
    const { unmount } = renderPage('/score/dominion');
    unmount();
    renderPage('/score/dominion');
    expect(box(/Nobles/)).toBeInTheDocument();
    cleanup();
    localStorage.setItem('gameroom:score:dominion:deal', '["Nobles","Witchy"]');
    renderPage('/score/dominion');
    expect(screen.queryByRole('spinbutton', { name: /Nobles/ })).not.toBeInTheDocument();
  });
});

describe('Dominion, the details', () => {
  const DOM = 'gameroom:score:dominion';
  const FIELDS = ['estates', 'duchies', 'provinces', 'curses', 'gardens', 'deck', 'duke', 'harem', 'mill', 'nobles'];
  const domPlayer = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    id,
    name,
    ...Object.fromEntries(FIELDS.map((f) => [f, ''])),
    ...over,
  });
  const text = (id: string) => document.getElementById(id)!.textContent;
  const tabs = () =>
    within(screen.getByRole('list', { name: 'Players' }))
      .getAllByRole('button')
      .map((b) => b.querySelector('span span')!.textContent)
      .sort();
  const columns = () =>
    within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .slice(1)
      .map((h) => [h.textContent, h.classList.contains('sc-win')]);

  it('loads a saved game it wrote, and starts fresh from a player it did not', () => {
    localStorage.setItem(
      DOM,
      JSON.stringify({ players: [domPlayer(0, 'Ann', { estates: '4' }), domPlayer(1, 'Bo')], active: 0 }),
    );
    const { unmount } = renderPage('/score/dominion');
    expect(tabs()).toEqual(['Ann', 'Bo']);
    expect(box(/Estates/)).toHaveValue(4);
    unmount();
    localStorage.setItem(
      DOM,
      JSON.stringify({ players: [domPlayer(0, 'Ann'), domPlayer(1, 'Bo', { mill: 3 })], active: 0 }),
    );
    renderPage('/score/dominion');
    expect(tabs()).toEqual(['Player 1', 'Player 2']);
  });

  it('keeps no Kingdom of its own until one is picked, and empties it for a new game', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem(`${DOM}:deal`, '["Mill"]');
    renderPage('/score/dominion');
    click('New game');
    expect(localStorage.getItem(`${DOM}:deal`)).toBe('[]');
  });

  it.each([
    ['an Estate', () => type(/Estates/, '1'), true],
    ['a Curse', () => type(/Curses/, '1'), true],
    ['nothing', () => {}, false],
    ['a zero', () => type(/Estates/, '0'), false],
  ])('asks before a new game for %s', (_what, score, asks) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage('/score/dominion');
    score();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(asks ? 1 : 0);
  });

  it('asks before a new game for the size of a deck alone', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    localStorage.setItem(`${DOM}:deal`, '["Gardens"]');
    renderPage('/score/dominion');
    type(/Cards in your deck/, '20');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("names each box's unit in the singular for one card, and says what it is worth", () => {
    renderPage('/score/dominion');
    type(/Estates/, '1');
    expect(text('sc-estates-unit')).toBe('card');
    expect(text('sc-estates-pts')).toBe('= 1 VP');
    expect(text('sc-estates-worth')).toBe('1 VP each');
    type(/Estates/, '2');
    expect(text('sc-estates-unit')).toBe('cards');
    expect(text('sc-estates-pts')).toBe('= 2 VP');
    type(/Curses/, '2');
    expect(text('sc-curses-pts')).toBe('= −2 VP');
    expect(text('sc-curses-worth')).toBe('−1 VP each');
    expect(text('sc-provinces-unit')).toBe('cards');
  });

  it('counts the cards in the deck by tens for each Gardens, in the singular for one', () => {
    localStorage.setItem(`${DOM}:deal`, '["Gardens"]');
    renderPage('/score/dominion');
    expect(text('sc-deck-unit')).toBe('cards');
    type(/Cards in your deck/, '1');
    expect(text('sc-deck-unit')).toBe('card');
    type(/Cards in your deck/, '42');
    expect(text('sc-deck-unit')).toBe('cards');
    expect(text('sc-deck-pts')).toBe('4 VP a Gardens');
    expect(text('sc-deck-worth')).toBe('Every card you have, for Gardens');
  });

  it('holds the cards to 0 and 99, and the deck to 0 and 999, with no minus', () => {
    localStorage.setItem(`${DOM}:deal`, '["Gardens"]');
    renderPage('/score/dominion');
    type(/Estates/, '-4');
    expect(box(/Estates/)).toHaveValue(0);
    type(/Estates/, '400');
    expect(box(/Estates/)).toHaveValue(99);
    type(/Cards in your deck/, '-4');
    expect(box(/Cards in your deck/)).toHaveValue(0);
    type(/Cards in your deck/, '5000');
    expect(box(/Cards in your deck/)).toHaveValue(999);
  });

  it('places and marks a lone scorer, and nobody before anyone has scored', () => {
    renderPage('/score/dominion');
    showResults();
    expect(cells('Place')).toEqual(['–', '–']);
    expect(columns()).toEqual([
      ['Player 1', false],
      ['Player 2', false],
    ]);
    expect(screen.queryByText(/^Player .* tie on/)).not.toBeInTheDocument();
    click(/^Player 1 /);
    type(/Provinces/, '1');
    showResults();
    expect(cells('Place')).toEqual(['1st', '2nd']);
    expect(cells('Total')).toEqual(['6', '0']);
    expect(columns()).toEqual([
      ['Player 1', true],
      ['Player 2', false],
    ]);
  });

  it('marks both players of a tie', () => {
    renderPage('/score/dominion');
    type(/Estates/, '2');
    click('Next: Player 2');
    type(/Estates/, '2');
    click('See results');
    expect(cells('Place')).toEqual(['1st', '1st']);
    expect(columns()).toEqual([
      ['Player 1', true],
      ['Player 2', true],
    ]);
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
