import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PadIcon from '../components/PadIcon';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import SheetPad from '../components/SheetPad';
import { ARKHAM, AZUL, DOMINION, SEVEN_WONDERS, TICKET_TO_RIDE, specFromSheet } from '../data/pads';
import { CollectionFixture } from './helpers/GamesFixture';
import { COLLECTION } from './helpers/collection';
import { cells, fill, heads, keys, rowNames, sheet, showResults, square, totals, winners } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';

// The score page of each game whose pad is written in code (data/pads.ts).

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const DEAL = 'gameroom:score:dominion:deal';
const show = (at: string, { start = true, collection = COLLECTION } = {}) => {
  const view = render(
    <CollectionFixture collection={collection}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
  if (start) startPad();
  return view;
};
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pictures = () =>
  Object.fromEntries(
    within(sheet())
      .getAllByRole('rowheader')
      .flatMap((h) => {
        const img = h.querySelector('img');
        return img ? [[h.getAttribute('aria-label'), img.dataset.picture]] : [];
      }),
  );
const pickKingdom = (...names: string[]) => localStorage.setItem(DEAL, JSON.stringify(names));
const ruleLinks = () => {
  click('Scoring Rules');
  return within(screen.getByRole('region', { name: 'Scoring rules' }))
    .getAllByRole('link')
    .map((a) => a.getAttribute('href')!);
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the pad an address puts up', () => {
  it.each([
    ['/score/azul', AZUL.fields.length, ['Player 1 0', 'Player 2 0']],
    ['/score/7-wonders', SEVEN_WONDERS.fields.length, ['Player 1 0', 'Player 2 0']],
    ['/score/arkham-horror-remastered', ARKHAM.fields.length, ['Team score 0']],
  ])('%s', (at, rows, columns) => {
    show(at);
    expect(rowNames()).toHaveLength(rows);
    expect(heads()).toEqual(columns);
  });

  it('is the live pad for Catan, seating its own number of players', () => {
    show('/score/catan/5-6-player-extension', { start: false });
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    startPad();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Dice log' })).toBeInTheDocument();
  });

  it.each([
    ['/score/azul', 'Azul'],
    ['/score/7-wonders', '7 Wonders'],
    ['/score/catan', 'Catan'],
    ['/score/catan/cities-and-knights', 'Catan: Cities & Knights'],
  ])('names %s with no game from the query', (at, name) => {
    show(at, { collection: [] });
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it('keeps each game apart, under its own name', () => {
    show('/score/azul');
    fill('Score track, all rounds', '30');
    expect(localStorage.getItem('gameroom:score:pad:azul')).toContain('"track":"30"');
  });
});

describe('a row’s icon', () => {
  const label = 'Complete gem sets';
  const card = {
    type: 'sheet' as const,
    direction: 'high' as const,
    categories: [{ id: 'gems', label, rate: null, held: null, sources: [] }],
  };
  const { cover, fields } = specFromSheet(card, 'suspicion');
  const icon = fields[0]!.icon!;
  const art = `https://store.example/art/suspicion-${cover}.webp`;

  it('is cut from the cover it was drawn on, and drawn otherwise', () => {
    const { container, rerender } = render(<PadIcon icon={icon} art={art} cover={cover} />);
    const crop = container.querySelector<HTMLElement>('[data-crop]')!;
    expect(crop.style.getPropertyValue('--cover')).toBe(`url("${art}")`);
    expect(crop.style.getPropertyValue('--crop-size')).toBe('769.23%');
    for (const other of [
      <PadIcon key="a" icon={icon} art="/art/suspicion-new.webp" cover={cover} />,
      <PadIcon key="b" icon={icon} cover={cover} />,
      <PadIcon key="c" icon={icon} art={art} />,
      <PadIcon key="d" icon={{ glyph: 'coin', tint: 'gold' }} art={art} cover={cover} />,
    ]) {
      rerender(other);
      expect(container.querySelector('[data-crop]')).toBeNull();
      expect(container.querySelector('svg')).not.toBeNull();
    }
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('text-award-fg');
  });

  it('is cut from the cover its sheet is given', () => {
    render(
      <MemoryRouter>
        <SheetPad slug="suspicion" rules={card} seats={{ min: 2, max: 6 }} ruleLines={() => []} art={art} />
      </MemoryRouter>,
    );
    startPad();
    expect(sheet().querySelector('[data-crop]')).not.toBeNull();
  });

  it.each([
    ['azul', AZUL],
    ['arkham-horror-remastered', ARKHAM],
  ])('is a picture on every row of %s', (slug, spec) => {
    show(`/score/${slug}`);
    expect(sheet().querySelectorAll('tbody th img')).toHaveLength(spec.fields.length);
  });
});

describe('Taco vs Burrito', () => {
  it('works the meal out from its cards, and doubles it', () => {
    show('/score/taco-vs-burrito');
    for (const key of ['3', '2']) fireEvent.click(within(keys()).getByRole('button', { name: key }));
    expect(within(keys()).queryByRole('button', { name: 'Ticket made' })).toBeNull();
    fireEvent.click(square('Hot Sauce Bosses'));
    fireEvent.click(within(keys()).getByRole('button', { name: '2' }));
    fireEvent.click(square('Hot Sauce Bosses'));
    expect(keys().querySelector('output')!.textContent).toBe('×4');
    expect([cells('Ingredients')[0], cells('Hot Sauce Bosses')[0], totals()[0]]).toEqual(['5', '×4', '20']);
    fireEvent.click(within(keys()).getByRole('button', { name: '0' }));
    expect([cells('Hot Sauce Bosses')[0], totals()[0]]).toEqual(['0', '5']);
  });
});

describe('7 Wonders', () => {
  it('has a picture on every row', () => {
    show('/score/7-wonders');
    expect(Object.keys(pictures())).toEqual(SEVEN_WONDERS.fields.map((f) => f.label));
  });
});

describe('Ticket to Ride', () => {
  const US = ['1', '2', '3', '4', '5', '6'];
  const EUROPE = ['1', '2', '3', '4', '6', '8'];

  it('has the map’s own rows, each route drawn as its cars', () => {
    const { unmount } = show('/score/ticket-to-ride');
    expect(rowNames()).toEqual([
      ...US.map((n) => `${n}-train routes`),
      'Destination tickets',
      'Longest Continuous Path',
    ]);
    unmount();
    show('/score/ticket-to-ride?map=europe');
    expect(rowNames()).toEqual([
      ...EUROPE.map((n) => `${n}-train routes`),
      'Destination tickets',
      'European Express',
      'Stations kept',
    ]);
    const cars = (n: string) =>
      within(sheet())
        .getByRole('rowheader', { name: `${n}-train routes` })
        .querySelector<HTMLElement>('[data-cars] > span')!.style.width;
    expect([cars('1'), cars('8')]).toEqual(['12px', '96px']);
    expect(within(sheet()).getByRole('rowheader', { name: '1-train routes' })).toHaveTextContent(/^1 train$/);
    expect(within(sheet()).getByRole('rowheader', { name: '8-train routes' })).toHaveTextContent(/^8 trains$/);
    expect(pictures()).toEqual({
      'Destination tickets': 'ticket-made',
      'European Express': 'longest-path',
      'Stations kept': 'station',
    });
  });

  it('starts every player in Europe with three stations, which alone is no score', () => {
    show('/score/ticket-to-ride?map=europe');
    expect(cells('Stations kept')).toEqual(['12', '12']);
    expect(totals()).toEqual(['12', '12']);
    const confirm = vi.spyOn(window, 'confirm');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('lets tied players both score the longest path', () => {
    show('/score/ticket-to-ride');
    fill('Longest Continuous Path', '+10');
    fill('Longest Continuous Path', '+10', 'Player 2');
    expect(totals()).toEqual(['10', '10']);
  });

  it('breaks a tie on tickets completed, and says so', () => {
    show('/score/ticket-to-ride');
    fill('Destination tickets', '4');
    fill('3-train routes', '1', 'Player 2');
    showResults();
    expect(cells('Place')).toEqual(['1st', '2nd']);
    expect(
      screen.getByText('Player 1 and Player 2 tie on 4 points, broken on tickets completed: Player 1 1, Player 2 0.'),
    ).toBeInTheDocument();
  });

  it('shares a tie nothing breaks', () => {
    show('/score/ticket-to-ride');
    fill('3-train routes', '1');
    fill('3-train routes', '1', 'Player 2');
    showResults();
    expect(winners()).toEqual(['Player 1', 'Player 2']);
    expect(screen.getByText(/ tie on /)).toHaveTextContent(/so they share 1st place\.$/);
  });

  it('reads the map’s own rulebook, before and after Start', () => {
    const { unmount } = show('/score/ticket-to-ride', { start: false });
    expect(ruleLinks().every((href) => !href.includes('europe'))).toBe(true);
    unmount();
    show('/score/ticket-to-ride?map=europe');
    expect(ruleLinks().every((href) => href.includes('europe'))).toBe(true);
  });
});

describe('Dominion', () => {
  const BASE = ['Estates', 'Duchies', 'Provinces', 'Curses'];

  it('has the base cards, and a Kingdom card that scores only once picked', () => {
    const { unmount } = show('/score/dominion');
    expect(rowNames()).toEqual(BASE);
    unmount();
    pickKingdom('Duke', 'Nobles', 'Village');
    show('/score/dominion');
    expect(rowNames()).toEqual([...BASE, 'Duke', 'Nobles']);
  });

  it('asks the size of the deck for Gardens, last, as its count', () => {
    pickKingdom('Gardens', 'Duke', 'Harem (Farm)', 'Mill', 'Nobles');
    show('/score/dominion');
    expect(rowNames()).toEqual([...BASE, 'Gardens', 'Duke', 'Harem (Farm)', 'Mill', 'Nobles', 'Cards in your deck']);
    fill('Gardens', '2');
    fill('Cards in your deck', '42');
    expect([cells('Gardens')[0], cells('Cards in your deck')[0], totals()[0]]).toEqual(['8', '42', '8']);
    expect(pictures()).toEqual({
      Estates: 'estate',
      Duchies: 'duchy',
      Provinces: 'province',
      Curses: 'curse',
      Gardens: 'gardens',
      Duke: 'duke',
      'Harem (Farm)': 'harem',
      Mill: 'mill',
      Nobles: 'nobles',
    });
    expect(DOMINION.fields.at(-1)!.id).toBe('deck');
  });

  it('opens a card’s own rule from its name, in the book it is in', () => {
    pickKingdom('Duke');
    show('/score/dominion');
    const page = (label: string) => {
      click(`${label}, how it scores`);
      const rules = screen.getByRole('dialog', { name: label });
      const [link] = within(rules).getAllByRole('link');
      const seen = [rules.querySelector('li')!.textContent, link!.getAttribute('href')];
      click(`Close ${label}`);
      return seen;
    };
    expect(page('Estates')).toEqual([
      expect.stringContaining('Each Estate is worth 1 victory point.'),
      expect.not.stringContaining('intrigue'),
    ]);
    expect(page('Duke')).toEqual([expect.stringContaining('for every Duchy'), expect.stringContaining('intrigue')]);
  });

  it('says a tie may go to a player with fewer turns', () => {
    show('/score/dominion');
    fill('Estates', '2');
    fill('Estates', '2', 'Player 2');
    showResults();
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 win.2 VP');
    expect(
      screen.getByText(
        'Player 1 and Player 2 tie on 2 VP, so they share 1st place, unless one of them had fewer turns.',
      ),
    ).toBeInTheDocument();
  });

  it('clears the Kingdom with the scores on New game, which no other game does', () => {
    pickKingdom('Mill');
    const { unmount } = show('/score/7-wonders');
    click('New game');
    expect(localStorage.getItem(DEAL)).toBe('["Mill"]');
    unmount();
    show('/score/dominion');
    click('New game');
    startPad();
    expect(rowNames()).toEqual(BASE);
  });
});

describe('7 Wonders', () => {
  it('goes below zero for Military alone, and works out the science sets', () => {
    show('/score/7-wonders');
    fill('Military', '-6');
    for (const symbol of ['Tablets', 'Compasses', 'Gears']) fill(symbol, '1');
    expect(cells('Military')[0]).toBe('−6');
    expect(within(sheet()).getByRole('img', { name: '7, Science sets, Player 1, worked out' })).toBeInTheDocument();
    expect(totals()[0]).toBe('4');
    fireEvent.click(square('Wonder'));
    expect(screen.queryByRole('button', { name: 'Below zero' })).toBeNull();
  });

  it('breaks a tie on coins, and says so', () => {
    show('/score/7-wonders');
    fill('Treasury', '3');
    fill('Treasury', '5', 'Player 2');
    showResults();
    expect(winners()).toEqual(['Player 2']);
    expect(
      screen.getByText('Player 1 and Player 2 tie on 1 VP, broken on coins: Player 1 3, Player 2 5.'),
    ).toBeInTheDocument();
  });
});

it('has a short name wherever a coded pad’s full one would not fit', () => {
  for (const { fields } of [AZUL, ARKHAM, DOMINION, SEVEN_WONDERS, TICKET_TO_RIDE])
    for (const f of fields) expect((f.short ?? f.label).length).toBeLessThanOrEqual(11);
});
