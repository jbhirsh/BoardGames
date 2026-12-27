import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PadFields from '../components/PadFields';
import PadIcon from '../components/PadIcon';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import TablePad from '../components/TablePad';
import { ARKHAM, AZUL, type PadSpec } from '../data/pads';
import { CollectionFixture } from './helpers/GamesFixture';
import { COLLECTION } from './helpers/collection';
import { mountPad } from './helpers/startPad';

// Each field the one pad draws, and which pad the score page puts up.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SPEC: PadSpec = {
  sides: 'players',
  best: 'high',
  fields: [
    { id: 'plain', label: 'Plain', input: 'number' },
    { id: 'noted', label: 'Noted', note: 'As printed', input: 'number' },
    { id: 'rated', label: 'Rated', input: 'number', points: { each: 1, per: 3 } },
    { id: 'capped', label: 'Capped', input: 'count', max: 2, icon: { glyph: 'coin', tint: 'gold' } },
    { id: 'open', label: 'Open', input: 'count' },
  ],
};

describe("the one pad's fields", () => {
  const onValue = vi.fn<(id: string, text: string) => void>();
  const fields = (values: Record<string, string> = {}) =>
    render(<PadFields spec={SPEC} form="f" values={values} onValue={onValue} holds={() => false} onHold={() => {}} />);
  const button = (name: string) => screen.getByRole('button', { name });
  const row = (label: string) => screen.getByText(label).closest('.sc-row')!;

  it('notes a field only where it has something to say', () => {
    fields();
    expect(row('Plain').querySelector('label > span > span')).toBeNull();
    expect(row('Noted').querySelectorAll('label > span > span span')).toHaveLength(1);
    expect(row('Noted')).toHaveTextContent('As printed');
    expect(row('Rated').querySelectorAll('label > span > span span')).toHaveLength(1);
    expect(row('Rated')).toHaveTextContent('3 rated = 1 pt');
  });

  it('draws an icon for the field that has one alone', () => {
    fields();
    expect(row('Plain').querySelector('label svg')).toBeNull();
    expect(row('Capped').querySelector('label svg')).not.toBeNull();
  });

  it('steps a count between nothing and its most', () => {
    fields();
    expect(button('Fewer Capped')).toBeDisabled();
    expect(button('More Capped')).toBeEnabled();
    cleanup();
    fields({ capped: '2', open: '50' });
    expect(button('More Capped')).toBeDisabled();
    expect(button('More Open')).toBeEnabled();
    onValue.mockClear();
    fireEvent.click(button('Fewer Capped'));
    fireEvent.click(button('More Open'));
    expect(onValue.mock.calls).toEqual([
      ['capped', '1'],
      ['open', '51'],
    ]);
  });

  it('tints an icon', () => {
    const { container } = render(<PadIcon icon={{ glyph: 'coin', tint: 'gold' }} />);
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('text-award-fg');
  });
});

describe("the table pad's sheet", () => {
  const table = () =>
    render(
      <MemoryRouter>
        <TablePad spec={ARKHAM} storageKey="t" ruleLines={[]} slug="a" />
      </MemoryRouter>,
    );
  const total = () => screen.getByRole('region', { name: 'Team score' });

  it('reads back only the boxes saved as text', () => {
    localStorage.setItem('t', JSON.stringify({ survivors: 5, gates: '2' }));
    table();
    expect(total()).toHaveTextContent('2 pts');
    expect(localStorage.getItem('t')).toBe(JSON.stringify({ gates: '2' }));
  });

  it('asks before clearing only where something is entered', () => {
    localStorage.setItem('t', JSON.stringify({ gates: '' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    table();
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(localStorage.getItem('t')).toBe('{}');
  });
});

describe('the pad the score page puts up', () => {
  const page = (at: string, collection = COLLECTION) =>
    mountPad(
      <CollectionFixture collection={collection}>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
  const byPlayer = () => screen.queryByRole('list', { name: 'Players' }) !== null;
  const byTable = () => screen.queryByRole('region', { name: 'Team score' }) !== null;
  const live = () => screen.queryByRole('radio', { name: 'Dice log' }) !== null;

  it.each([
    ['/score/azul', true, false, false],
    ['/score/arkham-horror-remastered', false, true, false],
    ['/score/catan', true, false, true],
    ['/score/dominion', true, false, false],
  ])('%s', (at, players, team, dice) => {
    page(at);
    expect([byPlayer(), byTable(), live()]).toEqual([players, team, dice]);
    expect(screen.queryAllByRole('list', { name: 'Players' })).toHaveLength(players ? 1 : 0);
  });

  it.each([
    ['/score/azul', 'Azul'],
    ['/score/catan', 'Catan'],
    ['/score/catan/cities-and-knights', 'Catan: Cities & Knights'],
  ])('names %s with no game from the query', (at, name) => {
    page(at, []);
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it('cuts a pad’s icons from the cover of the part it scores', () => {
    const withCover = COLLECTION.map((g) =>
      g.slug === 'azul' ? { ...g, img: `https://store.example/art/azul-${AZUL.cover}.webp` } : g,
    );
    page('/score/azul', withCover);
    expect(document.querySelector('[data-crop]')).not.toBeNull();
  });
});

describe('what the table and the setup start with', () => {
  it('has no box held on the table’s sheet', () => {
    const spec: PadSpec = {
      sides: 'table',
      best: 'high',
      fields: [{ id: 'bonus', label: 'Bonus', input: 'holder', points: { each: 5 } }],
    };
    render(
      <MemoryRouter>
        <TablePad spec={spec} storageKey="held" ruleLines={[]} slug="a" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('region', { name: 'Team score' })).toHaveTextContent('0 pts');
  });

  it('seats a live pad’s own number of players', () => {
    render(
      <CollectionFixture collection={COLLECTION}>
        <MemoryRouter initialEntries={['/score/catan/5-6-player-extension']}>
          <Routes>
            <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
  });
});
