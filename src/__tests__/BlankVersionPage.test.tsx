import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import BlankVersionPage from '../components/BlankVersionPage';
import type { Game, SubGame } from '../data/types';
import type { PagerControls } from '../hooks/useVersionPager';
import { renderRouted } from './routed';

// The header's own parts are stand-ins that keep what the page hands them.
const seen = vi.hoisted((): { item: unknown; kw: unknown } => ({ item: undefined, kw: undefined }));
vi.mock('../components/DifficultyMeta', () => ({
  default: ({ item }: { item: unknown }) => {
    seen.item = item;
    return null;
  },
}));
vi.mock('../components/HeaderFacts', () => ({
  FactPills: ({ difficulty }: { difficulty: ReactNode }) => <>{difficulty}</>,
  KeywordsLine: ({ kw }: { kw: unknown }) => {
    seen.kw = kw;
    return null;
  },
}));

afterEach(cleanup);

const pager = {
  name: 'Arkham',
  pages: 2,
  at: 1,
  go: vi.fn(),
  fitting: [],
  cur: undefined,
  shown: {},
} as unknown as PagerControls;
const game = { slug: 'arkham', name: 'Arkham', img: '/a.webp', kw: ['horror'], weight: 3 } as unknown as Game;
const sub = (over: Record<string, unknown> = {}) =>
  ({ slug: 'dunwich', name: 'Dunwich Horror', kind: 'expansion', ...over }) as unknown as SubGame;

describe('BlankVersionPage', () => {
  it('names the add-on and says its rulebook is not here yet', () => {
    renderRouted(<BlankVersionPage game={game} sub={sub({ short: 'To Dunwich.' })} pager={pager} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Dunwich Horror' })).toBeInTheDocument();
    expect(screen.getByText('To Dunwich.')).toBeInTheDocument();
    expect(screen.getByText('No rulebook for Dunwich Horror yet. It will be here once we do.')).toBeInTheDocument();
  });

  it('takes the add-on’s own keywords, else the game’s', () => {
    renderRouted(<BlankVersionPage game={game} sub={sub({ kw: ['mythos'] })} pager={pager} />);
    expect(seen.kw).toEqual(['mythos']);
    cleanup();
    renderRouted(<BlankVersionPage game={game} sub={sub()} pager={pager} />);
    expect(seen.kw).toEqual(['horror']);
  });

  it('takes the add-on’s own level when it has one, else the game’s', () => {
    const own = sub({ weight: 3.5 });
    renderRouted(<BlankVersionPage game={game} sub={own} pager={pager} />);
    expect(seen.item).toBe(own);
    cleanup();
    renderRouted(<BlankVersionPage game={game} sub={sub()} pager={pager} />);
    expect(seen.item).toBe(game);
  });
});
