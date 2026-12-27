import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { mountPad, showResults } from './helpers/startPad';
import { CollectionFixture } from './helpers/GamesFixture';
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

function renderPage(path = '/score/7-wonders', start = true) {
  return mountPad(
    <CollectionFixture>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
    { start },
  );
}

describe('ScoreCalculatorPage', () => {
  const noCards = (path: string, cardsStatus: 'loading' | 'failed', reload = () => {}) =>
    render(
      <CollectionFixture cards={undefined} cardsStatus={cardsStatus} reload={reload}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );

  it('draws no not-found page while the cards are still to come', () => {
    noCards('/score/mysterium', 'loading');
    expect(screen.queryByRole('heading', { name: 'No score calculator' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("says a card-drawn pad didn't load when the cards didn't, and asks again on Try again", () => {
    const reload = vi.fn();
    noCards('/score/mysterium', 'failed', reload);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('opens a pad written in code without the cards', () => {
    noCards('/score/7-wonders', 'failed');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // The page saves the game in progress; each test starts from a fresh one.
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('shows the not-found page for a game with no score calculator', () => {
    // Risk has no calculator: the slug decides, without falling back to 7
    // Wonders.
    renderPage('/score/risk');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
    expect(screen.getByText(/There's no score calculator for that game/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse the collection' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Score Calculator')).not.toBeInTheDocument();
    expect(screen.queryByText('7 Wonders')).not.toBeInTheDocument();
  });

  it('shows the not-found page for a slug that is no game at all', () => {
    renderPage('/score/not-a-game');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Player 1 / })).not.toBeInTheDocument();
  });

  /** The nudge the pad's box (ScorePadFrame) hands its score boxes. */
  const nudge = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[style*="--digit-nudge"]')!.style.getPropertyValue('--digit-nudge');

  it("nudges the score boxes' digits to the middle for the font in use", () => {
    // The page lays out a hidden line: 17px tall, its cap-high marker
    // sitting on a baseline 13px down. jsdom lays out nothing, so fake it.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rect =
        this.tagName === 'SPAN' ? { top: 101, bottom: 113, height: 12 } : { top: 100, bottom: 117, height: 17 };
      return { ...rect, left: 0, right: 0, width: 0, x: 0, y: rect.top, toJSON: () => ({}) } as DOMRect;
    });
    const { container } = renderPage();
    expect(nudge(container)).toBe('1.5px');
  });

  it('leaves the digits be where nothing is laid out', () => {
    const { container } = renderPage();
    expect(nudge(container)).toBe('0px');
    // The probe line is gone again.
    expect(document.body.querySelector('[style*="visibility: hidden"]')).toBeNull();
  });

  it('renders the score calculator title and 7 Wonders name', () => {
    renderPage();
    expect(screen.getByText('Score Calculator')).toBeInTheDocument();
    expect(screen.getByText('7 Wonders')).toBeInTheDocument();
  });

  it('starts with two players, and no Results button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /^Player 1 / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Player 2 / })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Results' })).not.toBeInTheDocument();
  });

  it('updates total when civilian score is entered', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '12' } });
    expect(screen.getByText('12 VP')).toBeInTheDocument();
  });

  it('adds a third player via the Add player button, before the game starts', () => {
    renderPage('/score/7-wonders', false);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(screen.getByRole('textbox', { name: 'Player 3 name' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: /^Player 3 / })).toBeInTheDocument();
  });

  it('removes a player via their remove button, before the game starts', () => {
    renderPage('/score/7-wonders', false);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    removeLast();
    expect(screen.queryByRole('textbox', { name: 'Player 3 name' })).not.toBeInTheDocument();
  });

  it('has no way to add or remove a player once the game has started', () => {
    renderPage();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /name$/ })).not.toBeInTheDocument();
  });

  it('does not show remove buttons when only two players remain', () => {
    renderPage('/score/7-wonders', false);
    expect(screen.queryByRole('button', { name: 'Remove Player 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Player 2' })).not.toBeInTheDocument();
  });

  it('renames a player in the setup', () => {
    renderPage('/score/7-wonders', false);
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: /^Alice / })).toBeInTheDocument();
  });

  it('computes science VP using the sets-plus-squares formula', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('tablets'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('compasses'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('gears'), { target: { value: '2' } });
    // 2^2 + 2^2 + 2^2 + 7*min(2,2,2) = 4+4+4+14 = 26
    expect(document.getElementById('sc-science-vp')).toHaveTextContent('26 VP');
  });

  it("shows treasury's VP note from the start, so the first coin moves nothing", () => {
    renderPage();
    const points = () => document.getElementById('sc-coins-vp')!;
    expect(points()).toHaveTextContent('0 VP');
    // Worked out, so a box to read and never one to type in.
    expect(points().querySelector('input')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Treasury/), { target: { value: '9' } });
    expect(points()).toHaveTextContent('3 VP');
  });

  it('clamps non-military fields to 0 minimum', () => {
    renderPage();
    const civilian = screen.getByLabelText(/Civilian/) as HTMLInputElement;
    fireEvent.change(civilian, { target: { value: '-5' } });
    expect(civilian.value).toBe('0');
  });

  it('floors a science symbol count at 0', () => {
    renderPage();
    const tablets = screen.getByLabelText('tablets') as HTMLInputElement;
    fireEvent.change(tablets, { target: { value: '-2' } });
    expect(tablets.value).toBe('0');
  });

  it('allows negative military scores', () => {
    renderPage();
    const military = screen.getByLabelText(/Military/) as HTMLInputElement;
    fireEvent.change(military, { target: { value: '-3' } });
    expect(military.value).toBe('-3');
  });

  it('shows the results as a score sheet, a row per category and a column per player', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Treasury/), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: /^Player 2 / }));
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('tablets'), { target: { value: '2' } });
    showResults();

    const sheet = screen.getByRole('table', { name: 'Scores by category' });
    const columns = within(sheet)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(columns).toEqual(['Category', 'Player 1', 'Player 2']);
    const row = (name: string) => within(sheet).getByRole('rowheader', { name }).closest('tr')!;
    const cells = (name: string) =>
      within(row(name))
        .getAllByRole('cell')
        .map((td) => td.textContent);
    expect(cells('Civilian')).toEqual(['10', '25']);
    // Treasury shows its points, and the coins they came from.
    expect(cells('Treasury')).toEqual(['2, from 7 coins', '0']);
    expect(cells('Science')).toEqual(['0', '4']);
    expect(cells('Total')).toEqual(['12', '29']);
    expect(cells('Place')).toEqual(['2nd', '1st']);
    // The winner's column is shaded.
    expect(within(sheet).getByRole('columnheader', { name: 'Player 2' })).toHaveClass('sc-win');
    expect(within(sheet).getByRole('columnheader', { name: 'Player 1' })).not.toHaveClass('sc-win');
    expect(screen.queryByText(/tie on \d+ VP/)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'A tie on victory points goes to the tied player with the most coins in their treasury; a tie on coins is not broken further.',
      ),
    ).toBeInTheDocument();
  });

  function playerScores(values: Record<string, string>) {
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });
    }
  }

  it('breaks a tie on points with coins, and says so', () => {
    renderPage();
    playerScores({ Civilian: '8', Treasury: '5' }); // 8 + 1 = 9
    fireEvent.click(screen.getByRole('button', { name: /^Player 2 / }));
    playerScores({ Civilian: '8', Treasury: '3' }); // 8 + 1 = 9
    showResults();

    const sheet = screen.getByRole('table', { name: 'Scores by category' });
    const place = within(within(sheet).getByRole('rowheader', { name: 'Place' }).closest('tr')!).getAllByRole('cell');
    expect(place.map((td) => td.textContent)).toEqual(['1st', '2nd']);
    expect(
      screen.getByText('Player 1 and Player 2 tie on 9 VP; coins break the tie: Player 1 5, Player 2 3.'),
    ).toBeInTheDocument();
  });

  it('lets players level on points and coins share the place', () => {
    renderPage();
    playerScores({ Civilian: '8', Treasury: '4' });
    fireEvent.click(screen.getByRole('button', { name: /^Player 2 / }));
    playerScores({ Civilian: '8', Treasury: '4' });
    showResults();

    const sheet = screen.getByRole('table', { name: 'Scores by category' });
    const place = within(within(sheet).getByRole('rowheader', { name: 'Place' }).closest('tr')!).getAllByRole('cell');
    expect(place.map((td) => td.textContent)).toEqual(['1st', '1st']);
    expect(
      within(sheet)
        .getAllByRole('columnheader')
        .filter((th) => th.classList.contains('sc-win')),
    ).toHaveLength(2);
    expect(
      screen.getByText('Player 1 and Player 2 tie on 9 VP and 4 coins, so they share 1st place.'),
    ).toBeInTheDocument();
  });

  it('hands the phone to the next player, then shows the results', () => {
    renderPage('/score/7-wonders', false);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(screen.getByRole('button', { name: /^Player 1 / }));
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    expect(screen.getByRole('button', { name: /^Player 2 / })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 3' }));
    expect(screen.getByRole('button', { name: /^Player 3 / })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'See results' }));
    expect(screen.getByRole('table', { name: 'Scores by category' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Results' })).toHaveFocus();
  });

  it('names an unnamed next player plainly', () => {
    renderPage('/score/7-wonders', false);
    fireEvent.change(screen.getByLabelText('Player 2 name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: 'Next: next player' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Player 2 / })).toBeInTheDocument();
  });

  it('marks nobody before anyone has scored', () => {
    renderPage();
    showResults();
    const sheet = screen.getByRole('table', { name: 'Scores by category' });
    const place = within(within(sheet).getByRole('rowheader', { name: 'Place' }).closest('tr')!).getAllByRole('cell');
    expect(place.map((td) => td.textContent)).toEqual(['–', '–']);
    expect(
      within(sheet)
        .getAllByRole('columnheader')
        .filter((th) => th.classList.contains('sc-win')),
    ).toHaveLength(0);
    expect(screen.queryByText(/tie on \d+ VP/)).not.toBeInTheDocument();
  });

  it('returns to a player card from the results view', () => {
    renderPage();
    showResults();
    expect(screen.queryByLabelText(/Civilian/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Player 1 / }));
    expect(screen.getByLabelText(/Civilian/)).toBeInTheDocument();
  });

  // Typing "-" then "2" in a real browser is covered by e2e/score.spec.ts;
  // jsdom can't hold a half-typed number.
  it('counts a negative military score against the total', () => {
    renderPage();
    const military = screen.getByLabelText(/Military/) as HTMLInputElement;
    fireEvent.change(military, { target: { value: '-2' } });
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '7' } });
    expect(military.value).toBe('-2');
    expect(screen.getByText('5 VP')).toBeInTheDocument();
  });

  it('has no plus-minus button: military takes a typed minus', () => {
    renderPage();
    expect(screen.queryByRole('button', { name: /Switch military sign/ })).toBeNull();
  });

  it('starts fields empty and drops a leading zero', () => {
    renderPage();
    const civilian = screen.getByLabelText(/Civilian/) as HTMLInputElement;
    expect(civilian.value).toBe('');
    fireEvent.change(civilian, { target: { value: '07' } });
    expect(civilian.value).toBe('7');
  });

  it('lets a field be cleared, counting it as zero', () => {
    renderPage();
    const civilian = screen.getByLabelText(/Civilian/) as HTMLInputElement;
    fireEvent.change(civilian, { target: { value: '12' } });
    fireEvent.change(civilian, { target: { value: '' } });
    expect(civilian.value).toBe('');
    expect(screen.getByText('Total').parentElement).toHaveTextContent('0 VP');
  });

  it('restores the game in progress after a reload', () => {
    const { unmount } = renderPage('/score/7-wonders', false);
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.change(screen.getByLabelText(/Military/), { target: { value: '-2' } });
    fireEvent.click(screen.getByRole('button', { name: /^Player 2 / }));
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '9' } });
    unmount();

    renderPage();
    expect(screen.getByLabelText(/Civilian/)).toHaveValue(9);
    fireEvent.click(screen.getByRole('button', { name: /^Alice / }));
    expect(screen.getByLabelText(/Military/)).toHaveValue(-2);
  });

  it('starts fresh when the saved game is unreadable', () => {
    localStorage.setItem('gameroom:score:7-wonders', '{"players":[{"id":1}],"active":0}');
    renderPage();
    expect(screen.getByRole('button', { name: /^Player 1 / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Player 2 / })).toBeInTheDocument();
  });

  it('starts fresh when the saved game repeats a player id', () => {
    const player = {
      id: 3,
      name: 'Ann',
      military: '',
      coins: '',
      wonder: '',
      civilian: '5',
      tablets: '',
      compasses: '',
      gears: '',
      commercial: '',
      guilds: '',
    };
    localStorage.setItem(
      'gameroom:score:7-wonders',
      JSON.stringify({ players: [player, { ...player, name: 'Bo' }], active: 0 }),
    );
    renderPage();
    expect(screen.getByRole('button', { name: /^Player 1 / })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ann' })).not.toBeInTheDocument();
  });

  it('starts fresh when the saved game is not JSON', () => {
    localStorage.setItem('gameroom:score:7-wonders', 'not json');
    renderPage();
    expect(screen.getByRole('button', { name: /^Player 1 / })).toBeInTheDocument();
  });

  it('starts a new game after confirming', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage('/score/7-wonders', false);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).toHaveBeenCalled();
    // The names stay, to confirm or change; the scores are gone.
    expect(screen.getByLabelText('Player 3 name')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByLabelText(/Civilian/)).toHaveValue(null);
  });

  it('keeps the scores when a new game is declined', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();
    fireEvent.change(screen.getByLabelText(/Civilian/), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByLabelText(/Civilian/)).toHaveValue(4);
  });

  it("names each box's unit in its description, and the points a converted one is worth", () => {
    renderPage();
    const box = (name: string) => screen.getByRole('spinbutton', { name });
    for (const name of ['Military', 'Wonder', 'Civilian (Blue)', 'Commercial (Yellow)', 'Guilds (Purple)']) {
      expect(box(name)).toHaveAccessibleDescription('VP');
    }
    expect(box('Treasury')).toHaveAccessibleDescription('coins 0 VP');
    for (const name of ['tablets', 'compasses', 'gears']) {
      expect(box(name)).toHaveAccessibleDescription('0 VP');
    }

    fireEvent.change(box('Treasury'), { target: { value: '11' } });
    expect(box('Treasury')).toHaveAccessibleDescription('coins 3 VP');
    // The points are Treasury's alone: once, beside its label, and in no other box's description.
    expect(document.getElementById('sc-coins-vp')).toHaveTextContent('3 VP');
    expect(box('Wonder')).toHaveAccessibleDescription('VP');
    fireEvent.change(box('tablets'), { target: { value: '3' } });
    fireEvent.change(box('gears'), { target: { value: '1' } });
    // 3² + 1² = 10, and no full set.
    expect(box('gears')).toHaveAccessibleDescription('10 VP');
    expect(document.getElementById('sc-science-vp')).toHaveTextContent('10 VP');
  });

  it("puts a box's unit inside it, and a converted field's points beside its box", () => {
    const { container } = renderPage();
    const box = (name: string) => screen.getByRole('spinbutton', { name });
    const unitIn = (input: HTMLElement) => input.parentElement!.querySelector('.sc-unit');
    expect(unitIn(box('Wonder'))).toHaveTextContent('VP');
    expect(unitIn(box('Treasury'))).toHaveTextContent('coins');
    // Treasury's points sit at the right, beside the box, as Science's do, yet out of the box's name.
    expect((box('Treasury') as HTMLInputElement).labels![0]).toHaveTextContent(/^Treasury$/);
    expect(container.querySelector('#sc-coins-vp')).toHaveTextContent('0 VP');
    // The icons say which symbol, so no unit is said; the points are at the row's right.
    for (const name of ['tablets', 'compasses', 'gears']) expect(unitIn(box(name))).toBeNull();
    const scienceVP = container.querySelector('.sc-science-section #sc-science-vp');
    expect(scienceVP).toHaveTextContent('0 VP');
    fireEvent.change(box('tablets'), { target: { value: '2' } });
    expect(scienceVP).toHaveTextContent('4 VP');
  });

  it("sets a box's score and unit as one line, the input as wide as the score", () => {
    renderPage();
    const box = (name: string) => screen.getByRole('spinbutton', { name });
    const chars = (input: HTMLElement) => input.style.getPropertyValue('--chars');
    // The wrapper is the box: it wears the category's colour, and holds the
    // score, a space and the unit.
    const treasury = box('Treasury').parentElement!;
    expect(treasury).toHaveClass('sc-field');
    expect(treasury.style.getPropertyValue('--box-color')).toBe('color-mix(in srgb, #c90 40%, var(--color-field))');
    expect(treasury.textContent).toBe(' coins');
    // An empty box still has room for its placeholder's 0.
    expect(chars(box('Treasury'))).toBe('1');
    fireEvent.change(box('Treasury'), { target: { value: '23' } });
    expect(chars(box('Treasury'))).toBe('2');
    fireEvent.change(box('Military'), { target: { value: '-12' } });
    expect(chars(box('Military'))).toBe('3');
    // A science box is a plain input, coloured itself.
    expect(box('gears')).not.toHaveAttribute('style', expect.stringContaining('--chars'));
    expect(box('gears').style.getPropertyValue('--box-color')).toBe(
      'color-mix(in srgb, var(--color-science) 40%, var(--color-field))',
    );
  });

  it('calls the wonder row Wonder, as the results sheet does', () => {
    renderPage();
    expect(screen.getByRole('spinbutton', { name: 'Wonder' })).toBeInTheDocument();
    expect(screen.queryByText(/Wonder Stages/)).not.toBeInTheDocument();
  });

  it("opens a phone's number pad for every score box", () => {
    renderPage();
    const boxes = screen.getAllByRole('spinbutton');
    expect(boxes).toHaveLength(9);
    for (const box of boxes.filter((b) => b.id !== 'sc-military')) expect(box).toHaveAttribute('inputmode', 'numeric');
    // Military goes negative; [0-9]* rejects that and number pads lack minus,
    // so use a minus keyboard.
    expect(screen.getByRole('spinbutton', { name: 'Military' })).not.toHaveAttribute('inputmode');
    for (const box of boxes.filter((b) => b.id !== 'sc-military')) expect(box).toHaveAttribute('pattern', '[0-9]*');
    expect(screen.getByRole('spinbutton', { name: 'Military' })).not.toHaveAttribute('pattern');
  });

  it('keeps the screen on while scoring', async () => {
    const request = vi.fn(async () =>
      Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {}) }),
    );
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    try {
      const { unmount } = renderPage();
      await act(async () => {});
      expect(request).toHaveBeenCalledWith('screen');
      unmount();
      // No calculator, no lock.
      request.mockClear();
      renderPage('/score/risk');
      await act(async () => {});
      expect(request).not.toHaveBeenCalled();
    } finally {
      delete (navigator as { wakeLock?: unknown }).wakeLock;
    }
  });

  it('highlights the player whose form is open, and only theirs', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /^Player 1 / })).toHaveClass('active');
    expect(screen.getByRole('button', { name: /^Player 2 / })).not.toHaveClass('active');
    fireEvent.click(screen.getByRole('button', { name: /^Player 2 / }));
    expect(screen.getByRole('button', { name: /^Player 2 / })).toHaveClass('active');
    expect(screen.getByRole('button', { name: /^Player 1 / })).not.toHaveClass('active');
  });

  it('highlights no player while results are showing', () => {
    renderPage();
    showResults();
    expect(screen.getByRole('button', { name: /^Player 1 / })).not.toHaveClass('active');
    expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument();
  });
});
