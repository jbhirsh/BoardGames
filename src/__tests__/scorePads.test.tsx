import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, createMemoryRouter, RouterProvider } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { CollectionFixture } from './helpers/GamesFixture';

function renderPage(path: string) {
  return render(
    <CollectionFixture>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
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
    expect(screen.getByRole('button', { name: 'United States' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Europe' })).toHaveAttribute('aria-pressed', 'false');
  });

  it("names a box's unit in the singular for one", () => {
    renderPage('/score/ticket-to-ride');
    type(/1-train route\b/, '1');
    expect(document.getElementById('sc-route-1-unit')).toHaveTextContent('route');
    expect(document.getElementById('sc-route-1-unit')).not.toHaveTextContent('routes');
  });

  it("scores Europe's 8-train routes and stations, and its own bonus", () => {
    renderPage('/score/ticket-to-ride');
    expect(screen.queryByRole('spinbutton', { name: /8-train/ })).not.toBeInTheDocument();
    click('Europe');
    expect(screen.queryByRole('spinbutton', { name: /5-train/ })).not.toBeInTheDocument();
    type(/8-train/, '1');
    type(/Stations kept/, '7');
    expect(box(/Stations kept/)).toHaveValue(3);
    expect(screen.getByText('33 points')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /European Express/ })).toBeInTheDocument();
  });

  it("keeps the map with the game, and ranks the table with the rulebook's tie-breaks", () => {
    const { unmount } = renderPage('/score/ticket-to-ride');
    click('Europe');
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

    renderPage('/score/ticket-to-ride');
    expect(screen.getByRole('button', { name: 'Europe' })).toHaveAttribute('aria-pressed', 'true');
    click('Results');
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
    click('Results');
    expect(
      screen.getByText('Player 1 and Player 2 tie on 4 points, broken on tickets completed: Player 1 1, Player 2 0.'),
    ).toBeInTheDocument();
    expect(cells('Place')).toEqual(['1st', '2nd']);
  });

  it("crowns nobody before anyone has scored, Europe's kept stations aside", () => {
    renderPage('/score/ticket-to-ride');
    click('Europe');
    expect(box(/Stations kept/)).toHaveValue(3);
    expect(screen.getByText('12 points')).toBeInTheDocument();
    click('Results');
    expect(cells('Place')).toEqual(['–', '–']);
  });

  it("opens on Europe from Europe's rules tab, whatever was played last", () => {
    localStorage.setItem('gameroom:score:ticket-to-ride:map', '"usa"');
    renderPage('/score/ticket-to-ride?map=europe');
    expect(screen.getByRole('button', { name: 'Europe' })).toHaveAttribute('aria-pressed', 'true');
  });

  it("starts fresh when a saved player isn't one it wrote, and ignores a map it doesn't know", () => {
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
    localStorage.setItem('gameroom:score:ticket-to-ride:map', '"mars"');
    renderPage('/score/ticket-to-ride');
    expect(screen.queryByRole('button', { name: 'Ann' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'United States' })).toHaveAttribute('aria-pressed', 'true');
  });

  it("ignores a saved map that isn't JSON", () => {
    localStorage.setItem('gameroom:score:ticket-to-ride:map', 'europe');
    renderPage('/score/ticket-to-ride');
    expect(screen.getByRole('button', { name: 'United States' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Dominion', () => {
  it('counts the base cards, and the Kingdom cards only once ticked', () => {
    renderPage('/score/dominion');
    type(/Provinces/, '4');
    type(/Duchies/, '3');
    type(/Curses/, '2');
    expect(screen.getByText('31 VP')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /Duke/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duke' }));
    type(/Duke/, '2');
    expect(screen.getByText('37 VP')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Gardens' }));
    type(/^Gardens/, '1');
    type(/Cards in your deck/, '42');
    expect(screen.getByText('41 VP')).toBeInTheDocument();
    // Unticked, a card scores nothing again, though its count stays.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duke' }));
    expect(screen.getByText('35 VP')).toBeInTheDocument();
  });

  it('lists the ticked Kingdom cards on the sheet, and says how a tie is settled', () => {
    renderPage('/score/dominion');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Nobles' }));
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
    renderPage('/score/dominion');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mill' }));
    type(/Mill/, '3');
    click('New game');
    expect(screen.getByRole('checkbox', { name: 'Mill' })).not.toBeChecked();
    expect(screen.getByText('0 VP')).toBeInTheDocument();
  });

  it("keeps the Kingdom across a reload, but not one it doesn't know", () => {
    localStorage.setItem('gameroom:score:dominion:kingdom', '["mill","witch"]');
    const { unmount } = renderPage('/score/dominion');
    expect(screen.getByRole('checkbox', { name: 'Mill' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Harem (Farm)' }));
    unmount();
    renderPage('/score/dominion');
    expect(screen.getByRole('checkbox', { name: 'Harem (Farm)' })).toBeChecked();
  });
});

describe('the round-by-round pad', () => {
  it('scores Uno: who went out takes the points left in the other hands', () => {
    renderPage('/score/uno');
    expect(screen.getByRole('status')).toHaveTextContent('First to 500 wins.');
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
    ).toEqual(['Player 10', 'Player 240']);
    expect(cells('Total')).toEqual(['0', '40']);
    expect(screen.getByRole('heading', { name: 'Round 2' })).toBeInTheDocument();
    expect(screen.getByText('Round 1 added.')).toBeInTheDocument();
  });

  it('folds the players away once a round is in, and crowns the leader in the standings', () => {
    const { container } = renderPage('/score/uno');
    const players = container.querySelector('details')!;
    expect(players).toHaveAttribute('open');
    expect(screen.queryByText(/Partners sit opposite/)).not.toBeInTheDocument();
    click('Player 2', group('Who went out?'));
    type('Player 1', '40');
    click('Add round 1');
    expect(players).not.toHaveAttribute('open');
    const [first, second] = within(screen.getByRole('region', { name: 'Standings' })).getAllByRole('listitem');
    expect(second).toHaveClass('sc-win');
    expect(second.querySelector('svg')).not.toBeNull();
    expect(first).not.toHaveClass('sc-win');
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
    renderPage('/score/card-deck/spades');
    expect(screen.getByText('Partners sit opposite: players 1 and 3 against 2 and 4.')).toBeInTheDocument();
  });

  it('adds and removes players only before the first round, and names them', () => {
    renderPage('/score/card-deck/rummy');
    click('+ Add player');
    fireEvent.change(screen.getByLabelText('Player 3 name'), { target: { value: 'Cy' } });
    click('Remove Player 2');
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual(['Player 1', 'Cy']);
    click('Cy', group('Who went out?'));
    click('Add hand 1');
    expect(screen.queryByRole('button', { name: '+ Add player' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.getByText(/before the first hand/)).toBeInTheDocument();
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
    expect(screen.getByRole('status')).toHaveTextContent('First to 100; then the lowest score wins.');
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
    expect(screen.getByRole('status')).toHaveTextContent('9 holes; the lowest total wins. 2 of 9 played.');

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
    renderPage('/score/uno');
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: ' ' } });
    click('Player 2', group('Who went out?'));
    expect(box('Player 1')).toBeInTheDocument();
    expect(within(group('Who went out?')).getByRole('button', { name: 'Player 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue(' ');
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
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
    await act(async () => {
      await router.navigate('/score/card-deck/golf');
    });
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Player 1');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gameroom:score:golf')!)).toEqual({
      names: ['Player 1', 'Player 2'],
      rounds: [],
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
    renderPage('/score/card-deck/spades');
    expect(screen.getByText('Partners sit opposite: players 1 and 3 against 2 and 4.')).toBeInTheDocument();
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
    renderPage('/score/card-deck/euchre');
    fireEvent.change(screen.getByLabelText('Partnership 1 name'), { target: { value: 'Us' } });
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
    expect(confirm).toHaveBeenLastCalledWith('Clear every round and start a new game? The players stay.');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('New game started.')).toBeInTheDocument();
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
    click('New game', screen.getByRole('region', { name: 'Standings' }));
    expect(confirm).toHaveBeenCalledTimes(1);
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
      const { unmount: done } = renderPage('/score/card-deck/rummy');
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
  const tokenOf = (name: string) => screen.getByRole('img', { name: (label) => label.startsWith(`${name} has `) });
  const give = (name: string) => click(`Give ${name} a favor token`);
  const typeNames = (names: string[]) =>
    names.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Player ${i + 1} name`), { target: { value: n } }));
  const save = () => click('Save');

  it('starts with two players as placeholders, adds up to six and takes one away before Save', () => {
    renderPage('/score/love-letter');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    expect(screen.getByLabelText('Player 1 name')).toHaveAttribute('placeholder', 'Player 1');
    expect(screen.queryByLabelText('Player 3 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    for (let n = 3; n <= 6; n++) click('Add a player');
    expect(screen.getByLabelText('Player 6 name')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a player' })).not.toBeInTheDocument();
    click('Remove Player 6');
    expect(screen.queryByLabelText('Player 6 name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a player' })).toBeInTheDocument();
  });

  it('sets the tokens to win by the players, locks the players on Save, and ends there', () => {
    renderPage('/score/love-letter');
    click('Add a player');
    click('Add a player');
    typeNames(['Dana', 'Sam']);
    save();
    // Saved: names are text, no way to add or remove, and a heart a token to win (4 players).
    expect(screen.queryByLabelText('Player 1 name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a player' })).not.toBeInTheDocument();
    expect(tokenOf('Dana')).toHaveAccessibleName('Dana has 0 of 4 tokens');
    give('Dana');
    give('Dana');
    give('Sam');
    expect(tokenOf('Dana')).toHaveAccessibleName('Dana has 2 of 4 tokens');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    give('Dana');
    give('Dana');
    expect(screen.getByRole('status')).toHaveTextContent('Dana wins.4 tokens');
    // Sam, still short, can take their token for the same round; Dana, who has won, has no pill.
    expect(screen.queryByRole('button', { name: 'Give Dana a favor token' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Give Sam a favor token' })).toBeInTheDocument();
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

  it('takes away the player asked for, with their name, before Save', () => {
    renderPage('/score/love-letter');
    click('Add a player');
    typeNames(['Ana', 'Ben', 'Cy']);
    click('Remove Ben');
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
    expect(screen.getByLabelText('Player 2 name')).toHaveValue('Cy');
    expect(screen.queryByLabelText('Player 3 name')).not.toBeInTheDocument();
    // Two are left: no player can be removed.
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
  });

  it('asks before New game while a game is under way, not before one is over or not begun', () => {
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
    expect(confirm).toHaveBeenCalledTimes(1);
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

  it('opens its Scoring Rules with the rulebook pages', () => {
    renderPage('/score/love-letter');
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    expect(within(rules).getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'false');
    click('Scoring Rules');
    expect(within(rules).getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(rules).getAllByRole('link', { name: 'Rulebook, page 7' })).toHaveLength(2);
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
    click('Save');
    expect(screen.getByRole('heading', { name: "Owls's turn" })).toBeInTheDocument();
    expect(screen.getByText('Round 1 of 1')).toBeInTheDocument();

    for (let i = 0; i < 3; i++) more('Cards guessed');
    more('Squeaked or skipped');
    expect(screen.getByText('Owls gets')).toBeInTheDocument();
    expect(screen.getByText('Team 2 gets')).toBeInTheDocument();
    endTurn();
    expect(score('Owls')).toHaveTextContent('3');
    expect(score('Team 2')).toHaveTextContent('1');
    expect(screen.getByRole('heading', { name: "Team 2's turn" })).toBeInTheDocument();

    for (let i = 0; i < 2; i++) more('Cards guessed');
    endTurn();
    // 3 to 3: a tie, so one more turn each.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Round 2 of 2')).toBeInTheDocument();
    more('Cards guessed');
    endTurn();
    endTurn();
    expect(screen.getByRole('status')).toHaveTextContent('Owls wins by 1 point.4 points');
  });

  it('keeps the game over a reload, and New game goes back to the setup', () => {
    const { unmount } = renderPage('/score/caroling-charades');
    click('Save');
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
    click('Save');
    for (let i = 0; i < 7; i++) more('3-point phrases');
    more('Skipped');
    expect(screen.getByText('+20')).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End the game' })).toBeInTheDocument();
    expect(score('Player 1')).toHaveTextContent('20');
    more('1-point words');
    fireEvent.click(screen.getByRole('button', { name: 'End the game' }));
    expect(screen.getByRole('status')).toHaveTextContent('Team Is So-So At Make Words21 points');
  });

  it('lets the timer start, pause and reset, and keeps points addable', () => {
    renderPage('/score/taboo');
    click('Save');
    fireEvent.click(screen.getByRole('button', { name: 'Start the timer' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume the timer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset the timer' }));
    expect(screen.getByRole('button', { name: 'Start the timer' })).toHaveTextContent('1:00');
  });

  it('shows its Scoring Rules closed, with the rulebook pages', () => {
    renderPage('/score/taboo');
    click('Save');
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
    click('Save');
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
    click('Save');
    expect(screen.getByRole('button', { name: 'End turn · Cats is next' })).toBeInTheDocument();
    expect(screen.getByText('1 point to Cats each')).toBeInTheDocument();
    more('Squeaked or skipped');
    expect(screen.getByText('Cats gets')).toBeInTheDocument();
    endTurn();
    expect(screen.getByRole('button', { name: 'End turn · Owls is next' })).toBeInTheDocument();
    expect(screen.getByText('1 point to Owls each')).toBeInTheDocument();
  });

  it('asks before New game only while a game is under way', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage('/score/taboo');
    click('Save');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
    click('Save');
    more('Cards guessed');
    endTurn();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(score('Team 2')).toHaveTextContent('0');
    expect(score('Team 1')).toHaveTextContent('1');
    // A finished game starts over without asking.
    endTurn();
    for (let i = 0; i < 4; i++) endTurn();
    expect(screen.getByRole('status')).toBeInTheDocument();
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Team 1 name')).toBeInTheDocument();
  });

  it("shows a two-player turn's skips as a minus, and a team's single point in the singular", () => {
    renderPage('/score/poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    click('Save');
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
