// The switch from code cards to approved ones (#575): which pad and which setup card a visitor gets.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { codeHasPart } from '../data/codeCards';
import { readCards } from '../data/gameCards';
import { lacksKingdom, padSwitches, staysInCode } from '../data/padSwitch';
import { scorePadFor, TOKEN_GAMES } from '../data/scoreCalculators';
import { codePadInProgress } from '../hooks/codePadInProgress';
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
  it('is the stored one once its rules and calculator are both approved', () => {
    show(stored('uno'), '/score/uno');
    expect(isStored()).toBe(true);
  });

  it.each(['scoring', 'calculator'] as const)('stays the code one with only the %s approved', (kind) => {
    show(stored('uno', [kind]), '/score/uno');
    expect(isStored()).toBe(false);
  });

  it('is a game inside’s own, saved under its part', () => {
    show(stored('card-deck.hearts'), '/score/card-deck/hearts');
    expect(isStored()).toBe(true);
    expect(localStorage.getItem('gameroom:score:card:card-deck.hearts')).not.toBeNull();
  });

  it('is never the game’s own card for a game inside with a pad', () => {
    show(stored('card-deck'), '/score/card-deck/hearts');
    expect(isStored()).toBe(false);
  });

  it('stays the code one while a game is under way on it', () => {
    localStorage.setItem('gameroom:score:uno', JSON.stringify({ names: ['A', 'B'], rounds: [], started: true }));
    show(stored('uno'), '/score/uno');
    expect(isStored()).toBe(false);
  });

  it('keeps 7 Wonders, Ticket to Ride, Dominion and the campaign sheet in code', () => {
    for (const slug of ['7-wonders', 'ticket-to-ride', 'dominion', 'dungeon-crawler-carl-unstoppable'])
      expect(staysInCode(scorePadFor(slug)!), slug).toBe(true);
    expect(staysInCode(scorePadFor('uno')!)).toBe(false);
  });
});

describe('a switched pad’s seats and saved game', () => {
  it('seats what the code pad did with no approved setup card', () => {
    show(stored('uno'), '/score/uno');
    for (let i = 0; i < 8; i++) fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(screen.getAllByRole('textbox')).toHaveLength(10);
  });

  const addAll = () => {
    for (let i = 0; i < 8; i++) {
      const add = screen.queryByRole('button', { name: 'Add player' });
      if (add) fireEvent.click(add);
    }
    return screen.getAllByRole('textbox').length;
  };

  it('seats what a token pad did', () => {
    show(stored('love-letter'), '/score/love-letter');
    expect(addAll()).toBe(TOKEN_GAMES['love-letter'].maxPlayers);
  });

  it('seats by the approved setup card over the code pad’s', () => {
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
    expect(addAll()).toBe(3);
  });

  it('draws neither pad while the answer is out', () => {
    render(
      <CollectionFixture collectionStatus="loading">
        <MemoryRouter initialEntries={['/score/uno']}>
          <Routes>
            <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  });

  it('asks again whether a game is under way when the page moves to another pad', () => {
    localStorage.setItem('gameroom:score:uno', JSON.stringify({ names: ['A', 'B'], rounds: [], started: true }));
    render(
      <CollectionFixture cards={new Map([...stored('uno'), ...stored('card-deck.hearts')])}>
        <MemoryRouter initialEntries={['/score/uno']}>
          <Link to="/score/card-deck/hearts">Hearts</Link>
          <Routes>
            <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(isStored()).toBe(false);
    fireEvent.click(screen.getByRole('link', { name: 'Hearts' }));
    expect(isStored()).toBe(true);
  });

  it('shows the code pad when the games answer fails', () => {
    render(
      <CollectionFixture collectionStatus="failed">
        <MemoryRouter initialEntries={['/score/uno']}>
          <Routes>
            <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getByRole('button', { name: 'Start' })).toBeVisible();
  });

  it('keeps a switched category pad apart from the code pad’s saved game', () => {
    const board = { type: 'categories', minPlayers: 2, maxPlayers: 4, categories: ['A', 'B'], ...SRC };
    const cards = readCards(
      [
        ['scoring', SCORING],
        ['calculator', board],
      ].map(([kind, body]) => ({ gameId: 'analyze-me', kind: kind as string, body: JSON.stringify(body) })),
    );
    show(cards, '/score/analyze-me');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(localStorage.getItem('gameroom:score:analyze-me')).toBeNull();
    expect(localStorage.getItem('gameroom:score:card:analyze-me')).toContain('"saved":true');
    cleanup();
    show(cards, '/score/analyze-me');
    expect(isStored()).toBe(true);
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

  it('is the approved one over the one written in code', () => {
    expect(lines('azul', card('approved-line')).lines.map((l) => l.id)).toEqual(['approved-line']);
    expect(lines('azul').lines.map((l) => l.id)).not.toContain('approved-line');
  });

  it('asks for a count on opening only where the code card did', () => {
    // A step that differs by count, so there is a count to ask for.
    const asking = {
      ...card('approved-line'),
      counts: [2, 3],
      lines: (n = 2) => [{ id: `l${n}`, text: [`${n}`] }],
      asks: true,
    };
    const picking = (slug: string, approved: typeof asking) =>
      renderHook(() => useSetupCard(slug, 0, approved)).result.current!.picking;
    // Azul’s code card never opens the Rule Helper; Catan’s does, whatever the approved card says.
    expect(picking('azul', asking)).toBe(false);
    expect(picking('catan', { ...asking, asks: false })).toBe(true);
    // A game with no card in code keeps the approved card’s own.
    expect(picking('no-code-card', asking)).toBe(true);
  });

  it('keeps the approved card’s ticks while the code card stands in for it', () => {
    localStorage.setItem('gameroom:setup:azul', JSON.stringify(['approved-line']));
    expect(lines('azul').ticked.size).toBe(0);
    expect(lines('azul', card('approved-line')).ticked.has('approved-line')).toBe(true);
  });
});

describe('a game under way on a code pad', () => {
  const saved = (key: string, value: unknown) => localStorage.setItem(`gameroom:score:${key}`, JSON.stringify(value));

  it.each([
    ['uno', { started: false, rounds: [] }, false],
    ['uno', { started: false, rounds: [1] }, true],
    ['love-letter', { saved: false, tokens: [0, 0] }, false],
    ['love-letter', { tokens: [0, 1] }, true],
    ['love-letter', { saved: true }, true],
    ['analyze-me', { saved: false }, false],
    ['analyze-me', { saved: true }, true],
    ['taboo', { names: ['', ''] }, true],
  ])('reads %s saved as %j', (slug, value, under) => {
    saved(slug, value);
    expect(codePadInProgress(scorePadFor(slug)!)).toBe(under);
  });

  it('is none with nothing, or nothing readable, saved', () => {
    expect(codePadInProgress(scorePadFor('uno')!)).toBe(false);
    localStorage.setItem('gameroom:score:uno', '{');
    expect(codePadInProgress(scorePadFor('uno')!)).toBe(false);
    saved('uno', 4);
    expect(codePadInProgress(scorePadFor('uno')!)).toBe(false);
    expect(codePadInProgress(scorePadFor('dominion')!)).toBe(false);
  });
});

describe('the rules the sheet and the API share', () => {
  it('needs rules and a playable calculator to switch a pad', () => {
    expect(padSwitches(undefined)).toBe(false);
    expect(padSwitches(stored('uno').get('uno'))).toBe(true);
    expect(padSwitches({ scoring: SCORING as never, calculator: { type: 'none', why: 'x', sources: [] } })).toBe(false);
  });

  it('holds Dominion’s setup to its Kingdom step, in the base game and Intrigue', () => {
    const without = { lines: [{ id: 's1' }] };
    expect(lacksKingdom('dominion', '', without)).toBe(true);
    expect(lacksKingdom('dominion', 'intrigue', without)).toBe(true);
    expect(lacksKingdom('dominion', 'seaside', without)).toBe(false);
    expect(lacksKingdom('uno', '', without)).toBe(false);
    expect(lacksKingdom('dominion', '', { lines: [{ id: 'kingdom' }] })).toBe(false);
  });

  it('knows which parts have an old version in code', () => {
    expect(codeHasPart('azul', 'setup')).toBe(true);
    expect(codeHasPart('card-deck', 'setup', 'hearts')).toBe(true);
    expect(codeHasPart('card-deck', 'scoring', 'hearts')).toBe(true);
    expect(codeHasPart('uno', 'calculator')).toBe(true);
    expect(codeHasPart('uno', 'howto')).toBe(false);
    expect(codeHasPart('azul', 'scoring')).toBe(false);
  });
});
