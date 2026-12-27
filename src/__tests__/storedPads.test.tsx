// Which score pad (#575) and which setup card a visitor gets from the approved cards.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { readCards } from '../data/gameCards';
import { lacksKingdom } from '../data/kingdomLine';
import { useSetupCard } from '../hooks/useSetupCard';
import { CollectionFixture } from './helpers/GamesFixture';

const SRC = { sources: [{ book: 1, page: 3, quote: 'first to 500 points wins' }] };
const SCORING = { rules: [{ id: 'r', text: 'Stored rule: first to **500** wins', outcome: 'win', ...SRC }] };
const BOARD = {
  type: 'scoreboard',
  target: 500,
  targetByCount: null,
  tokens: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
};
const stored = (gameId: string, kinds: ('scoring' | 'calculator')[] = ['scoring', 'calculator']) =>
  readCards(kinds.map((kind) => ({ gameId, kind, body: JSON.stringify(kind === 'scoring' ? SCORING : BOARD) })));

const show = (cards: ReturnType<typeof readCards>, at: string) =>
  render(
    <CollectionFixture cards={cards}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
const isStored = () => screen.queryByText(/Stored rule/) !== null;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('which pad shows', () => {
  it('is the stored one, with or without approved rules', () => {
    show(stored('uno'), '/score/uno');
    expect(isStored()).toBe(true);
    cleanup();
    show(stored('uno', ['calculator']), '/score/uno');
    expect(screen.getByRole('button', { name: 'Start' })).toBeVisible();
  });

  it('is a game inside’s own, saved under its part', () => {
    show(stored('card-deck.hearts'), '/score/card-deck/hearts');
    expect(isStored()).toBe(true);
    expect(localStorage.getItem('gameroom:score:card:card-deck.hearts')).not.toBeNull();
  });

  it('is the one in code for a game that has one, with the approved rules on it', () => {
    show(stored('dominion'), '/score/dominion');
    // A stored scoreboard would ask for 500 points; Dominion's own pad is up, with the stored rules.
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: 'More Estates' })).toBeInTheDocument();
    expect(isStored()).toBe(true);
  });

  it('shows the one in code with no rules card while nothing is approved for it', () => {
    show(new Map(), '/score/dominion');
    expect(screen.getByRole('button', { name: 'Start' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });

  it('starts Wavelength’s second team a point ahead, playing to the card’s target', () => {
    const teams = {
      type: 'teams',
      target: 10,
      turnSeconds: null,
      unit: 'points',
      turns: 3,
      turnsLabel: 'Rounds',
      kinds: [{ id: 'k1', label: 'Bullseye', note: '4 points', points: 4, to: 'self', ...SRC }],
      names: null,
      bands: null,
      twoPlayer: null,
      ...SRC,
    };
    show(readCards([{ gameId: 'wavelength', kind: 'calculator', body: JSON.stringify(teams) }]), '/score/wavelength');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByLabelText('Team 2: 1')).toBeInTheDocument();
    expect(screen.getByText('Round 1 · to 10')).toBeInTheDocument();
  });

  it('keeps a team or category pad’s game under the card’s own key', () => {
    const board = { type: 'categories', minPlayers: 2, maxPlayers: 4, categories: ['A', 'B'], ...SRC };
    const cards = readCards([{ gameId: 'analyze-me', kind: 'calculator', body: JSON.stringify(board) }]);
    show(cards, '/score/analyze-me');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(localStorage.getItem('gameroom:score:analyze-me')).toBeNull();
    expect(localStorage.getItem('gameroom:score:card:analyze-me')).toContain('"saved":true');
  });

  it('seats by the approved setup card', () => {
    const setup = {
      counts: [2, 3],
      levels: false,
      lines: [{ id: 'a', text: ['Deal'], counts: null, level: null, starts: false, ...SRC }],
    };
    const cards = readCards(
      [
        ['setup', setup],
        ['scoring', SCORING],
        ['calculator', BOARD],
      ].map(([kind, body]) => ({ gameId: 'uno', kind: kind as string, body: JSON.stringify(body) })),
    );
    show(cards, '/score/uno');
    for (let i = 0; i < 8; i++) {
      const add = screen.queryByRole('button', { name: 'Add player' });
      if (add) fireEvent.click(add);
    }
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });
});

describe('which setup card shows', () => {
  const card = (id: string) => ({
    counts: [2],
    tags: {},
    levels: false,
    lines: () => [{ id, text: [id] }],
  });
  const lines = (slug: string, approved?: ReturnType<typeof card>) =>
    renderHook(() => useSetupCard(slug, 2, approved)).result.current!;

  it('is the approved one, or none', () => {
    expect(lines('azul', card('approved-line')).lines.map((l) => l.id)).toEqual(['approved-line']);
    expect(renderHook(() => useSetupCard('azul', 2)).result.current).toBeNull();
  });

  it('keeps a saved tick while the card is on its way', () => {
    localStorage.setItem('gameroom:setup:azul', JSON.stringify(['approved-line']));
    const view = renderHook(({ approved }) => useSetupCard('azul', 2, approved), {
      initialProps: { approved: undefined as ReturnType<typeof card> | undefined },
    });
    view.rerender({ approved: card('approved-line') });
    expect(view.result.current!.ticked.has('approved-line')).toBe(true);
  });

  it('asks for a count on opening only where the card asks', () => {
    // A step that differs by count, so there is a count to ask for.
    const asking = {
      ...card('approved-line'),
      counts: [2, 3],
      lines: (n = 2) => [{ id: `l${n}`, text: [`${n}`] }],
    };
    const picking = (approved: typeof asking & { asks?: boolean }) =>
      renderHook(() => useSetupCard('azul', 0, approved)).result.current!.picking;
    expect(picking(asking)).toBe(false);
    expect(picking({ ...asking, asks: true })).toBe(true);
  });
});

describe('the Kingdom step', () => {
  it('holds Dominion’s setup to its Kingdom step, in the base game and Intrigue', () => {
    const without = { lines: [{ id: 's1' }] };
    expect(lacksKingdom('dominion', '', without)).toBe(true);
    expect(lacksKingdom('dominion', 'intrigue', without)).toBe(true);
    expect(lacksKingdom('dominion', 'seaside', without)).toBe(false);
    expect(lacksKingdom('uno', '', without)).toBe(false);
    expect(lacksKingdom('dominion', '', { lines: [{ id: 'kingdom' }] })).toBe(false);
  });
});
