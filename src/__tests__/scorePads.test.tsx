import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, createMemoryRouter, RouterProvider } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { CollectionFixture } from './helpers/GamesFixture';
import type { GamesData } from '../context/gamesContextValue';
import { SHELF } from './helpers/collection';
import { startPad, showResults } from './helpers/startPad';
import { removeLast } from './helpers/removeLast';

// The pads ask through useConfirm (a sheet); these tests are about what each pad asks and does with the answer, so the sheet is answered by window.confirm's spy. The sheet itself is ConfirmSheet.test.tsx's.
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
    ['/score/catan/cities-and-knights', 'a real add-on with no pad'],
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
    ['/score/card-deck/hearts', 'Hearts'],
    ['/score/love-letter', 'Love Letter'],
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

  it("plays Europe's map from ?map=europe, and ranks the table with the rulebook's tie-breaks", () => {
    const { unmount } = renderPage('/score/ticket-to-ride?map=europe');
    type(/4-train/, '1');
    click('+ Add ticket');
    type('Ticket 1 points', '5');
    click('Next: Player 2');
    type(/6-train/, '1');
    click('+ Add ticket');
    type('Ticket 1 points', '3');
    click('Missed', group('Ticket 1'));
    type(/Stations kept/, '1');
    unmount();

    renderPage('/score/ticket-to-ride?map=europe');
    expect(box(/Stations kept/)).toBeInTheDocument();
    showResults();
    expect(cells('Routes')).toEqual(['7', '15']);
    expect(cells('Tickets missed')).toEqual(['0', '−3']);
    // Player 1 never touched their stations: all three kept.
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

  it("crowns nobody before anyone has scored, Europe's kept stations aside", () => {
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
      .map((h) => [h.textContent, h.querySelector('svg') !== null]);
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

  it('places and crowns a lone scorer, and nobody who has not scored', () => {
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

  it('crowns neither player of a tie, nor anyone before a score', () => {
    renderPage('/score/ticket-to-ride');
    showResults();
    expect(columns()).toEqual([
      ['Player 1', false],
      ['Player 2', false],
    ]);
    expect(cells('Place')).toEqual(['–', '–']);
  });

  it('says how a tie is settled, on the map played', () => {
    const rule = (re: RegExp) => screen.getByText(re, { selector: 'li > span' }).textContent;
    const { unmount } = renderPage('/score/ticket-to-ride');
    showResults();
    expect(rule(/^A tie on points/)).toBe(
      'A tie on points goes to the player who completed more tickets, then to the holder of the Longest Continuous Path card',
    );
    unmount();
    renderPage('/score/ticket-to-ride?map=europe');
    showResults();
    expect(rule(/^A tie on points/)).toBe(
      'A tie on points goes to the player who completed more tickets, then to the one who built fewer stations, then to the holder of the European Express card',
    );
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
    expect(screen.getByText(/^A tie on points goes to the player who had fewer turns/)).toBeInTheDocument();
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
      .map((h) => [h.textContent, h.querySelector('svg') !== null]);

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

  it('places and crowns a lone scorer, and nobody before anyone has scored', () => {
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

  it('crowns both players of a tie', () => {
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

describe('the round-by-round pad', () => {
  it('scores Uno: who went out takes the points left in the other hands', () => {
    renderPage('/score/uno');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Add round 1' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('Choose who went out.');
    click('Player 2', group('Who went out?'));
    expect(screen.queryByRole('spinbutton', { name: 'Player 2' })).not.toBeInTheDocument();
    type('Player 1', '40');
    expect(screen.getByText('Player 1 0 · Player 2 +40')).toBeInTheDocument();
    click('Add round 1');
    expect(
      within(screen.getByRole('region', { name: 'Standings' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Player 1 0', 'Player 2 40']);
    expect(cells('Total')).toEqual(['0', '40']);
    expect(screen.getByRole('heading', { name: 'Round 2' })).toBeInTheDocument();
    expect(screen.getByText('Round 1 added.')).toBeInTheDocument();
  });

  it('locks the players in at Start, and crowns no one while the game is on', () => {
    renderPage('/score/uno', {}, { start: false });
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toBeInTheDocument();
    expect(screen.queryByText(/Partners sit opposite/)).not.toBeInTheDocument();
    click('Start');
    expect(screen.queryByRole('textbox', { name: 'Player 1 name' })).not.toBeInTheDocument();
    click('Player 2', group('Who went out?'));
    type('Player 1', '40');
    click('Add round 1');
    const [first, second] = within(screen.getByRole('region', { name: 'Standings' })).getAllByRole('listitem');
    expect(second.firstElementChild).not.toHaveClass('sc-win');
    expect(second.querySelector('svg')).toBeNull();
    expect(first.querySelector('svg')).toBeNull();
  });

  it("marks the round being fixed on the sheet, and says where Spades' partners sit", () => {
    renderPage('/score/card-deck/golf');
    type('Player 1', '4');
    type('Player 2', '5');
    click('Add hole 1');
    type('Player 1', '3');
    type('Player 2', '2');
    click('Add hole 2');
    const row = (n: number) => screen.getByRole('button', { name: `Fix hole ${n}` }).closest('tr')!;
    expect(row(1).querySelector('td')).not.toHaveClass('bg-blue-bg');
    click('Fix hole 1');
    expect(row(1).querySelector('td')).toHaveClass('bg-blue-bg');
    expect(row(1).querySelector('th')).toHaveClass('bg-blue-bg');
    expect(row(2).querySelector('td')).not.toHaveClass('bg-blue-bg');
    expect(row(2).querySelector('th')).not.toHaveClass('bg-blue-bg');
    renderPage('/score/card-deck/spades', {}, { start: false });
    expect(screen.getByText('Partners sit opposite: players 1 and 3 against 2 and 4.')).toBeInTheDocument();
  });

  it('adds and removes players only at the setup, and names them', () => {
    renderPage('/score/card-deck/rummy', {}, { start: false });
    click('Add player');
    fireEvent.change(screen.getByLabelText('Player 3 name'), { target: { value: 'Cy' } });
    removeLast();
    fireEvent.change(screen.getByLabelText('Player 2 name'), { target: { value: 'Cy' } });
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual(['Player 1', 'Cy']);
    click('Start');
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
    click('Cy', group('Who went out?'));
    click('Add hand 1');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it("scores Hearts, warning when a hand doesn't add up to 26 but taking it anyway", () => {
    renderPage('/score/card-deck/hearts');
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeDisabled();
    // Part-way in, a short hand is only progress.
    type('Player 1', '10');
    type('Player 2', '5');
    expect(screen.getByText("15 of the hand's 26 points so far.")).toBeInTheDocument();
    expect(screen.queryByText(/These add up to/)).not.toBeInTheDocument();
    // Every box in, or past 26 already, it's a warning.
    type('Player 3', '3');
    expect(screen.getByText(/These add up to 18/)).toBeInTheDocument();
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeEnabled();
    type('Player 3', '');
    type('Player 2', '25');
    expect(screen.getByText(/These add up to 35/)).toBeInTheDocument();
    type('Player 2', '5');
    type('Player 3', '11');
    expect(screen.queryByText(/These add up to|so far/)).not.toBeInTheDocument();
    click('Add hand 1');
    click('Player 3', group('Did anyone shoot the moon?'));
    expect(screen.getByText('Player 3 scores 0 and everyone else 26.')).toBeInTheDocument();
    click('Add hand 2');
    expect(cells('Total')).toEqual(['36', '31', '11']);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it("asks whether a hand all in one player's hands was a moon shot", () => {
    renderPage('/score/card-deck/hearts');
    type('Player 2', '26');
    expect(screen.getByText(/One player took all 26: did they shoot the moon\?/)).toBeInTheDocument();
    click('Player 2', group('Did anyone shoot the moon?'));
    expect(screen.queryByText(/One player took all 26/)).not.toBeInTheDocument();
  });

  it('ends Hearts when someone reaches 100, crowning the lowest', () => {
    localStorage.setItem(
      'gameroom:score:hearts',
      JSON.stringify({
        names: ['Ana', 'Ben', 'Cy'],
        rounds: [
          { game: 'hearts', moon: null, taken: [26, 0, 0] },
          { game: 'hearts', moon: null, taken: [26, 0, 0] },
          { game: 'hearts', moon: null, taken: [26, 0, 0] },
        ],
      }),
    );
    renderPage('/score/card-deck/hearts');
    type('Ana', '26');
    click('Add hand 4');
    expect(screen.getByRole('status')).toHaveTextContent('Ben and Cy tie for the win.0');
    // Over: the form gives way to New game, though a hand can still be fixed.
    expect(screen.queryByRole('heading', { name: 'Hand 5' })).not.toBeInTheDocument();
    click('Fix hand 2');
    expect(screen.getByRole('heading', { name: 'Fix hand 2' })).toBeInTheDocument();
  });

  it('fixes and deletes a round, asking before deleting', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage('/score/card-deck/golf');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).toHaveAccessibleDescription(
      "Enter every player's score, 0 included.",
    );
    type('Player 1', '4');
    click("± Switch Player 1's sign");
    type('Player 2', '12');
    click('Add hole 1');
    type('Player 1', '3');
    type('Player 2', '0');
    click('Add hole 2');
    expect(cells('Total')).toEqual(['−1', '12']);
    expect(screen.getByRole('status')).toHaveTextContent('2 of 9 played.');

    click('Fix hole 1');
    expect(screen.getByRole('heading', { name: 'Fix hole 1' })).toHaveFocus();
    expect(box('Player 1')).toHaveValue(-4);
    type('Player 2', '10');
    click('Save');
    expect(cells('Total')).toEqual(['−1', '10']);

    click('Fix hole 2');
    click('Cancel');
    expect(screen.getByRole('heading', { name: 'Hole 3' })).toBeInTheDocument();

    click('Fix hole 1');
    click('Delete');
    expect(confirm).toHaveBeenCalledWith('Delete hole 1?');
    expect(cells('Total')).toEqual(['3', '0']);
    expect(screen.getByText('Hole 1 deleted.')).toBeInTheDocument();
  });

  it('keeps a Golf hole between -99 and 99', () => {
    renderPage('/score/card-deck/golf');
    type('Player 1', '-999999');
    type('Player 2', '999');
    expect(box('Player 1')).toHaveValue(-99);
    expect(box('Player 2')).toHaveValue(99);
  });

  it('labels a seat whose name was cleared by its number', () => {
    renderPage('/score/uno', {}, { start: false });
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: ' ' } });
    click('Start');
    click('Player 2', group('Who went out?'));
    expect(box('Player 1')).toBeInTheDocument();
    expect(within(group('Who went out?')).getByRole('button', { name: 'Player 1' })).toBeInTheDocument();
  });

  it("keeps each card game's table to itself when Back and Forward move between them", async () => {
    localStorage.setItem(
      'gameroom:score:hearts',
      JSON.stringify({ names: ['Ana', 'Ben', 'Cy'], rounds: [{ game: 'hearts', moon: null, taken: [26, 0, 0] }] }),
    );
    const router = createMemoryRouter([{ path: '/score/:slug/:part?', element: <ScoreCalculatorPage /> }], {
      initialEntries: ['/score/card-deck/hearts'],
    });
    render(
      <CollectionFixture>
        <RouterProvider router={router} />
      </CollectionFixture>,
    );
    expect(screen.getByRole('region', { name: 'Standings' })).toHaveTextContent('Ana');
    await act(async () => {
      await router.navigate('/score/card-deck/golf');
    });
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Player 1');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gameroom:score:golf')!)).toEqual({
      names: ['Player 1', 'Player 2'],
      rounds: [],
      started: false,
    });
    expect((JSON.parse(localStorage.getItem('gameroom:score:hearts')!) as { names: string[] }).names).toEqual([
      'Ana',
      'Ben',
      'Cy',
    ]);
  });

  it('keeps a round when its deletion is declined', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage('/score/card-deck/golf');
    type('Player 1', '1');
    type('Player 2', '2');
    click('Add hole 1');
    click('Fix hole 1');
    click('Delete');
    expect(cells('Total')).toEqual(['1', '2']);
  });

  it('ends Golf after nine holes', () => {
    localStorage.setItem(
      'gameroom:score:golf',
      JSON.stringify({
        names: ['Ana', 'Ben'],
        rounds: Array.from({ length: 8 }, () => ({ game: 'golf', scores: [3, 4] })),
      }),
    );
    renderPage('/score/card-deck/golf');
    type('Ana', '10');
    type('Ben', '0');
    click('Add hole 9');
    expect(screen.getByRole('status')).toHaveTextContent('Ben wins.32');
  });

  it('scores Spades by partnership, partners sitting opposite, with bags carried', () => {
    renderPage('/score/card-deck/spades', {}, { start: false });
    expect(screen.getByText('Partners sit opposite: players 1 and 3 against 2 and 4.')).toBeInTheDocument();
    click('Start');
    const bids = [3, 4, 2, 0];
    const tricks = [4, 5, 2, 2];
    bids.forEach((b, i) => type(`Player ${i + 1} bid`, String(b)));
    tricks.forEach((t, i) => type(`Player ${i + 1} tricks`, String(t)));
    // Players 1 and 3 bid 5 and take 6: 51 and a bag. Player 2 bids 4 and
    // takes 5 (41, a bag); player 4's nil fails (-100), its 2 tricks bags
    // that score nothing.
    expect(screen.getByText('Player 1 & Player 3 +51 · Player 2 & Player 4 −59')).toBeInTheDocument();
    click('Add hand 1');
    const [us, them] = within(screen.getByRole('region', { name: 'Standings' })).getAllByRole('listitem');
    expect(within(us).getByText('51')).toBeInTheDocument();
    expect(within(us).getByText('1 bag')).toBeInTheDocument();
    expect(within(them).getByText('−59')).toBeInTheDocument();
    expect(within(them).getByText('3 bags')).toBeInTheDocument();
  });

  it("warns when a Spades hand's tricks aren't 13, and needs every box", () => {
    renderPage('/score/card-deck/spades');
    [1, 2, 3].forEach((i) => type(`Player ${i} bid`, '3'));
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeDisabled();
    type('Player 4 bid', '3');
    [1, 2, 3, 4].forEach((i) => type(`Player ${i} tricks`, '3'));
    expect(screen.getByText('The tricks add up to 12. A hand has 13.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeEnabled();
  });

  it('scores Euchre for the makers, renaming the partnerships', () => {
    renderPage('/score/card-deck/euchre', {}, { start: false });
    fireEvent.change(screen.getByLabelText('Partnership 1 name'), { target: { value: 'Us' } });
    click('Start');
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toHaveAccessibleDescription('Choose who chose trump.');
    click('Us', group('Who chose trump?'));
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toHaveAccessibleDescription(
      'Choose how many tricks they took.',
    );
    click('5', group('Tricks they took'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'One of them went alone' }));
    click('Add hand 1');
    click('Team 2', group('Who chose trump?'));
    click('2', group('Tricks they took'));
    click('Add hand 2');
    expect(cells('Total')).toEqual(['6', '0']);
  });

  it('starts a new game with the same players, asking first', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPage('/score/card-deck/euchre');
    click('Team 1', group('Who chose trump?'));
    click('3', group('Tricks they took'));
    click('Add hand 1');
    click('New game');
    expect(cells('Total')).toEqual(['1', '0']);
    click('New game');
    expect(confirm).toHaveBeenLastCalledWith('Start a new game?');
    // Back at the setup, the names kept and the rounds gone.
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Partnership 1 name')).toHaveValue('Team 1');
    click('Start');
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
  });

  it("starts a new game without asking when nothing is scored yet, or from the finished game's button", () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem(
      'gameroom:score:euchre',
      JSON.stringify({
        names: ['Us', 'Them'],
        rounds: Array.from({ length: 5 }, () => ({ game: 'euchre', makers: 0, tricks: 5, alone: false })),
      }),
    );
    renderPage('/score/card-deck/euchre');
    expect(screen.getByRole('status')).toHaveTextContent('Us wins.10');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
    click('Start');
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("restores the game in progress, and starts fresh from anything it didn't write", () => {
    const { unmount } = renderPage('/score/card-deck/rummy');
    click('Player 1', group('Who went out?'));
    type('Player 2', '17');
    click('Add hand 1');
    unmount();
    const again = renderPage('/score/card-deck/rummy');
    expect(cells('Total')).toEqual(['17', '0']);
    again.unmount();

    for (const saved of [
      'not json',
      '7',
      JSON.stringify({ names: ['Solo'], rounds: [] }),
      JSON.stringify({ names: ['A', 'B'], rounds: [{ game: 'uno', out: 0, hands: [0, 1] }] }),
      JSON.stringify({ names: ['A', 3], rounds: [] }),
      JSON.stringify({ names: ['A', 'B'], rounds: 'none' }),
    ]) {
      localStorage.setItem('gameroom:score:rummy', saved);
      const { unmount: done } = renderPage('/score/card-deck/rummy', {}, { start: false });
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Player 1 name')).toHaveValue('Player 1');
      done();
    }
  });

  it('loads a saved Hearts moon and an Uno round back into the form to fix', () => {
    localStorage.setItem(
      'gameroom:score:hearts',
      JSON.stringify({ names: ['A', 'B', 'C'], rounds: [{ game: 'hearts', moon: 1, taken: [0, 0, 0] }] }),
    );
    const { unmount } = renderPage('/score/card-deck/hearts');
    click('Fix hand 1');
    expect(within(group('Did anyone shoot the moon?')).getByRole('button', { name: 'B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    unmount();
    localStorage.setItem(
      'gameroom:score:uno',
      JSON.stringify({ names: ['A', 'B'], rounds: [{ game: 'uno', out: 1, hands: [33, 0] }] }),
    );
    renderPage('/score/uno');
    click('Fix round 1');
    expect(box('A')).toHaveValue(33);
    expect(within(group('Who went out?')).getByRole('button', { name: 'B' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Love Letter', () => {
  const tokenOf = (name: string) => screen.getByRole('group', { name: (label) => label.startsWith(`${name} has `) });
  /** Taps the next heart: the one after the player's last filled one. */
  const give = (name: string) => {
    const n = Number(/has (\d+) of/.exec(tokenOf(name).getAttribute('aria-label') ?? '')?.[1]);
    click(`Set ${name} to ${n + 1} ${n === 0 ? 'token' : 'tokens'}`);
  };
  const typeNames = (names: string[]) =>
    names.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Player ${i + 1} name`), { target: { value: n } }));
  const save = () => click('Start');

  it('starts with two players as placeholders, adds up to six and takes one away before Start', () => {
    renderPage('/score/love-letter');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    expect(screen.getByLabelText('Player 1 name')).toHaveAttribute('placeholder', 'Player 1');
    expect(screen.queryByLabelText('Player 3 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    for (let n = 3; n <= 6; n++) click('Add player');
    expect(screen.getByLabelText('Player 6 name')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    removeLast();
    expect(screen.queryByLabelText('Player 6 name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeEnabled();
  });

  it('sets the tokens to win by the players, locks the players on Start, and ends there', () => {
    renderPage('/score/love-letter');
    click('Add player');
    click('Add player');
    typeNames(['Dana', 'Sam']);
    save();
    // Saved: names are text, no way to add or remove, and a heart a token to win (4 players).
    expect(screen.queryByLabelText('Player 1 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(tokenOf('Dana')).toHaveAccessibleName('Dana has 0 of 4 tokens');
    give('Dana');
    give('Dana');
    give('Sam');
    expect(tokenOf('Dana')).toHaveAccessibleName('Dana has 2 of 4 tokens');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    give('Dana');
    give('Dana');
    expect(screen.getByRole('status')).toHaveTextContent('Dana wins.4 tokens');
    // Sam, still short, can take their token for the same round.
    give('Sam');
    expect(tokenOf('Sam')).toHaveAccessibleName('Sam has 2 of 4 tokens');
  });

  it('fills every heart up to the one tapped, and takes the last filled one off', () => {
    renderPage('/score/love-letter');
    typeNames(['Ana', 'Ben']);
    save();
    click('Set Ana to 3 tokens');
    expect(tokenOf('Ana')).toHaveAccessibleName('Ana has 3 of 6 tokens');
    click('Set Ana to 3 tokens');
    expect(tokenOf('Ana')).toHaveAccessibleName('Ana has 2 of 6 tokens');
    click('Set Ana to 1 token');
    click('Set Ana to 1 token');
    expect(tokenOf('Ana')).toHaveAccessibleName('Ana has 0 of 6 tokens');
  });

  it('lets two players reach the tokens together', () => {
    renderPage('/score/love-letter');
    save();
    for (let i = 0; i < 5; i++) {
      give('Player 1');
      give('Player 2');
    }
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    give('Player 1');
    // Player 2 is still a token short, so can take theirs for the same round.
    give('Player 2');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 win.6 tokens');
  });

  it('keeps the game over a reload, and New game clears the tokens but not the players', () => {
    const { unmount } = renderPage('/score/love-letter');
    typeNames(['Priya', 'Sam']);
    save();
    give('Priya');
    unmount();
    renderPage('/score/love-letter');
    expect(tokenOf('Priya')).toHaveAccessibleName('Priya has 1 of 6 tokens');

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Priya');
    save();
    expect(tokenOf('Priya')).toHaveAccessibleName('Priya has 0 of 6 tokens');
  });

  it('takes the last player away before Start, down to two', () => {
    renderPage('/score/love-letter');
    click('Add player');
    typeNames(['Ana', 'Ben', 'Cy']);
    removeLast();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
    expect(screen.getByLabelText('Player 2 name')).toHaveValue('Ben');
    expect(screen.queryByLabelText('Player 3 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
  });

  it('asks before New game once a game has begun, even one that is over, but not before it has begun', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage('/score/love-letter');
    typeNames(['Ana', 'Ben']);
    save();
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
    save();
    give('Ana');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(tokenOf('Ana')).toHaveAccessibleName('Ana has 1 of 6 tokens');
    for (let i = 0; i < 5; i++) give('Ana');
    expect(screen.getByRole('status')).toHaveTextContent('Ana wins.6 tokens');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toBeInTheDocument();
    confirm.mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
  });

  it("reads a saved game's setup flag, whichever way it was saved", () => {
    localStorage.setItem(
      'gameroom:score:love-letter',
      JSON.stringify({ names: ['A', 'B'], tokens: [0, 0], saved: true }),
    );
    renderPage('/score/love-letter');
    expect(tokenOf('A')).toHaveAccessibleName('A has 0 of 6 tokens');
  });

  it('keeps a game with no tokens yet in its setup when it was saved before the setup step', () => {
    localStorage.setItem('gameroom:score:love-letter', JSON.stringify({ names: ['A', 'B'], tokens: [0, 0] }));
    renderPage('/score/love-letter');
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
  });

  it('Undo takes back the last heart tapped, one at a time, and is gone with none to take', () => {
    renderPage('/score/love-letter');
    save();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    give('Player 1');
    give('Player 2');
    give('Player 2');
    click('Undo');
    expect(tokenOf('Player 2')).toHaveAccessibleName('Player 2 has 1 of 6 tokens');
    click('Undo');
    expect(tokenOf('Player 2')).toHaveAccessibleName('Player 2 has 0 of 6 tokens');
    expect(tokenOf('Player 1')).toHaveAccessibleName('Player 1 has 1 of 6 tokens');
    click('Undo');
    expect(tokenOf('Player 1')).toHaveAccessibleName('Player 1 has 0 of 6 tokens');
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('Undo is cleared by New game, and takes back a winning heart', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage('/score/love-letter');
    save();
    for (let i = 0; i < 6; i++) give('Player 1');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.');
    click('Undo');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    give('Player 1');
    click('New game');
    save();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('colours each name as its card is on the other pads', () => {
    renderPage('/score/love-letter');
    save();
    expect(screen.getByText('Player 1')).toHaveClass('text-team-text-1');
    expect(screen.getByText('Player 2')).toHaveClass('text-team-text-2');
  });

  it('opens its Scoring Rules with the rulebook pages', () => {
    renderPage('/score/love-letter');
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    expect(within(rules).getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'false');
    click('Scoring Rules');
    expect(within(rules).getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(rules).getAllByRole('link', { name: 'Rulebook, page 7' })).toHaveLength(2);
  });

  const LL = 'gameroom:score:love-letter';
  const names = () => screen.getAllByRole('textbox').map((n) => (n as HTMLInputElement).value);
  const crowned = () =>
    within(screen.getByRole('region', { name: 'Tokens' }))
      .getAllByRole('listitem')
      .map((li) => li.querySelector('svg.text-award-fg') !== null);
  const put = (saved: unknown) => localStorage.setItem(LL, JSON.stringify(saved));

  it('loads a saved game for 2 to 6 players, and no other', () => {
    put({ names: ['A', 'B'], tokens: [1, 0], saved: true });
    const two = renderPage('/score/love-letter');
    expect(tokenOf('A')).toHaveAccessibleName('A has 1 of 6 tokens');
    two.unmount();
    const six = ['A', 'B', 'C', 'D', 'E', 'F'];
    put({ names: six, tokens: [0, 0, 3, 0, 0, 0], saved: true });
    const full = renderPage('/score/love-letter');
    expect(tokenOf('C')).toHaveAccessibleName('C has 3 of 3 tokens');
    full.unmount();
    put({ names: [], tokens: [], saved: true });
    renderPage('/score/love-letter');
    expect(names()).toEqual(['', '']);
  });

  it.each([
    ['names that are not all text', { names: ['A', 5], tokens: [0, 0] }],
    ['a number of names it cannot play', { names: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], tokens: [0, 0, 0, 0, 0, 0, 0] }],
    ['names that are one text', { names: 'ABCD', tokens: [0, 0, 0, 0] }],
    ['one name', { names: ['A'], tokens: [0] }],
  ])('starts fresh from a save with %s', (_what, saved) => {
    put(saved);
    renderPage('/score/love-letter');
    expect(names()).toEqual(['', '']);
  });

  it.each([
    ['not JSON', '{'],
    ['a number', '7'],
    ['null', 'null'],
  ])('starts fresh from a save that is %s', (_what, saved) => {
    localStorage.setItem(LL, saved);
    renderPage('/score/love-letter');
    expect(names()).toEqual(['', '']);
  });

  it('names a player by what is typed, trimmed, or by their place when it is blank', () => {
    put({ names: ['  Dana ', '   '], tokens: [0, 0], saved: true });
    renderPage('/score/love-letter');
    expect(tokenOf('Dana')).toHaveAccessibleName('Dana has 0 of 6 tokens');
    expect(tokenOf('Player 2')).toHaveAccessibleName('Player 2 has 0 of 6 tokens');
  });

  it('draws a heart for each token to win, filled for each held', () => {
    put({ names: ['A', 'B', 'C', 'D'], tokens: [0, 2, 0, 0], saved: true });
    renderPage('/score/love-letter');
    const hearts = tokenOf('B').querySelectorAll('svg');
    expect(hearts).toHaveLength(4);
    expect(Array.from(hearts).map((h) => h.getAttribute('fill'))).toEqual([
      'currentColor',
      'currentColor',
      'none',
      'none',
    ]);
    expect(Array.from(hearts).map((h) => h.getAttribute('class'))).toEqual([
      'size-5 flex-none text-vote',
      'size-5 flex-none text-vote',
      'size-5 flex-none text-text3',
      'size-5 flex-none text-text3',
    ]);
    expect(hearts[0].querySelector('path')).toHaveAttribute(
      'd',
      'M12 21s-8-5.3-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 5.7-8 11-8 11z',
    );
    expect(
      within(tokenOf('B'))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['true', 'true', 'false', 'false']);
  });

  it('crowns only the winner, once a player has the tokens to win', () => {
    put({ names: ['A', 'B', 'C', 'D'], tokens: [0, 0, 0, 0], saved: true });
    renderPage('/score/love-letter');
    expect(crowned()).toEqual([false, false, false, false]);
    give('B');
    expect(crowned()).toEqual([false, false, false, false]);
    give('C');
    give('C');
    expect(crowned()).toEqual([false, false, false, false]);
    give('C');
    give('C');
    expect(screen.getByRole('status')).toHaveTextContent('C wins.4 tokens');
    expect(crowned()).toEqual([false, false, true, false]);
  });

  it('says which clear it asks about, and clears nothing if the answer is no', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    put({ names: ['A', 'B'], tokens: [0, 0], saved: true });
    renderPage('/score/love-letter');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
    click('Start');
    give('A');
    click('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(tokenOf('A')).toHaveAccessibleName('A has 1 of 6 tokens');
    confirm.mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('A');
  });

  it('starts fresh from anything it did not save itself', () => {
    localStorage.setItem('gameroom:score:love-letter', JSON.stringify({ names: ['A', 'B'], tokens: [9, 0] }));
    renderPage('/score/love-letter');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    expect(screen.queryByRole('img', { name: /tokens$/ })).not.toBeInTheDocument();
  });

  it('reads a game saved before the setup step as under way once a token is given', () => {
    localStorage.setItem('gameroom:score:love-letter', JSON.stringify({ names: ['A', 'B'], tokens: [1, 0] }));
    renderPage('/score/love-letter');
    expect(tokenOf('A')).toHaveAccessibleName('A has 1 of 6 tokens');
  });
});

describe('the team pad', () => {
  const more = (label: string) => click(`More ${label}`);
  const endTurn = () => fireEvent.click(screen.getByRole('button', { name: /^End (turn|the game)/ }));
  const score = (name: string) =>
    screen.getByLabelText((label) => label.startsWith(`${name}: `) && /^\d+$/.test(label.slice(name.length + 2)));

  it('asks for the teams and the turns each, then plays Taboo to its winner, and a tie one more turn', () => {
    renderPage('/score/taboo');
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
    expect(screen.getByRole('status')).toHaveTextContent('Owls won by 1 point.');
  });

  it('keeps the game over a reload, and New game goes back to the setup', () => {
    const { unmount } = renderPage('/score/caroling-charades');
    click('Start');
    more('Carols guessed');
    more('Carols guessed');
    endTurn();
    unmount();
    renderPage('/score/caroling-charades');
    expect(score('Team 2')).toHaveTextContent('0');
    expect(score('Team 1')).toHaveTextContent('2');
    expect(screen.getByText('Round 1 of 3')).toBeInTheDocument();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    click('New game');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('');
    expect(screen.getByText('Rounds')).toBeInTheDocument();
  });

  it("scores Poetry's two players on one slate, rates the total, and takes a point off a skip", () => {
    renderPage('/score/poetry-for-neanderthals');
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
    renderPage('/score/taboo');
    click('Start');
    expect(screen.queryByRole('button', { name: 'Reset the timer' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start the timer' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume the timer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset the timer' }));
    expect(screen.getByRole('button', { name: 'Start the timer' })).toHaveTextContent('1:00');
  });

  it("turns the timer amber for its last 10 seconds, then red at time's up", () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    try {
      renderPage('/score/taboo');
      click('Start');
      fireEvent.click(screen.getByRole('button', { name: 'Start the timer' }));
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
    renderPage('/score/taboo');
    click('Start');
    expect(screen.getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'false');
    click('Scoring Rules');
    expect(screen.getAllByRole('link', { name: 'Rulebook, page 2' })).toHaveLength(2);
  });

  it('keeps the turns between 1 and 9 and a count between 0 and 99', () => {
    renderPage('/score/taboo');
    const turns = () => screen.getByRole('button', { name: 'Fewer turns' }).nextElementSibling;
    while (!screen.getByRole('button', { name: 'Fewer turns' }).hasAttribute('disabled')) click('Fewer turns');
    expect(turns()).toHaveTextContent('1');
    while (!screen.getByRole('button', { name: 'More turns' }).hasAttribute('disabled')) click('More turns');
    expect(turns()).toHaveTextContent('9');
    expect(screen.getByRole('button', { name: 'More turns' })).toBeDisabled();
    click('Start');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeDisabled();
    more('Cards guessed');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeEnabled();
    click('Fewer Cards guessed');
    expect(screen.getByRole('button', { name: 'Fewer Cards guessed' })).toBeDisabled();
    for (let i = 0; i < 99; i++) more('Cards guessed');
    expect(screen.getByRole('button', { name: 'More Cards guessed' })).toBeDisabled();
    expect(screen.getByText('+99')).toBeInTheDocument();
  });

  it("names the team that plays next, and the other team in a squeak's note and line", () => {
    renderPage('/score/taboo');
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
    renderPage('/score/taboo');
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
    renderPage('/score/taboo');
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
    renderPage('/score/taboo');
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
    renderPage('/score/poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    click('Start');
    expect(screen.getByText('+0')).toBeInTheDocument();
    more('Skipped');
    expect(screen.getByText('\u22121')).toBeInTheDocument();
    expect(screen.queryByText(/gets$/)).not.toBeInTheDocument();
  });

  it("asks Poetry's teams for turns each, and its two players for turns each as Poet", () => {
    renderPage('/score/poetry-for-neanderthals');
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
    renderPage('/score/taboo');
    expect(screen.getByLabelText('Team 1 name')).toHaveValue('');
  });
});

describe('the Analyze Me category pad', () => {
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const chip = (player: string, category: string) => screen.getByRole('button', { name: `${player}: ${category}` });
  const typeNames = (names: string[]) =>
    names.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Player ${i + 1} name`), { target: { value: n } }));
  const start = (path = '/score/analyze-me') => {
    localStorage.clear();
    renderPage(path, {}, { start: false });
    typeNames(['Ana', 'Ben', 'Cy']);
    click('Start');
  };

  it('asks for three players to start, adds up to eight and takes one away', () => {
    localStorage.clear();
    renderPage('/score/analyze-me', {}, { start: false });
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
    renderPage('/score/analyze-me', {}, { start: false });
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
    expect(screen.getByRole('link', { name: 'Rulebook, page 4' })).toBeInTheDocument();
    expect(screen.queryByText(/guess every answer/)).not.toBeInTheDocument();
  });

  it('keeps the game over a reload, and New game clears the cards but not the players', () => {
    start();
    click('Cy: Social');
    cleanup();
    renderPage('/score/analyze-me', {}, { start: false });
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
    renderPage('/score/analyze-me', {}, { start: false });
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    localStorage.setItem('gameroom:score:analyze-me', '7');
    cleanup();
    renderPage('/score/analyze-me', {}, { start: false });
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
  });

  it('is named by its own header when the games query has nothing', () => {
    localStorage.clear();
    renderPage('/score/analyze-me', { collection: [] }, { start: false });
    expect(document.title).toBe('Analyze Me score · The Game Room');
  });
});
