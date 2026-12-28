import { describe, it, expect, afterEach, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameRow from '../components/GameRow';
import { FilterProvider } from '../context/FilterContext';
import { AuthContext } from '../context/authContextValue';
import { deckGame, quickGame } from './testData';
import { stubGraphql } from './helpers/graphqlFetch';
import { loaded } from './helpers/loaded';

afterEach(() => vi.restoreAllMocks());
// The sheets load lazily: loading their code is setup, not the test's time.
beforeAll(() => import('../components/EditGameSheet'));

describe('GameRow, for the owner', () => {
  it("opens the edit sheet for this game from the row's pencil, not the row's pop-up", async () => {
    stubGraphql({
      DraftWriteUpDraft: () => ({ writeUpDraft: null }),
      FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
      WriteUpDraft: () => ({ writeUpDraft: null }),
    });
    const onToggle = vi.fn();
    render(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: async () => {} }}>
        <MemoryRouter>
          <FilterProvider>
            <table>
              <tbody>
                <GameRow game={quickGame} isOpen={false} onToggle={onToggle} />
              </tbody>
            </table>
          </FilterProvider>
        </MemoryRouter>
      </AuthContext.Provider>,
    );
    fireEvent.click(screen.getByLabelText(`Edit ${quickGame.name}`, { selector: 'button' }));
    // The name is checked after: a query by name asks every element in turn, the slow part.
    await loaded(import('../components/EditGameSheet'));
    const sheet = screen.getByRole('dialog', { hidden: true });
    expect(sheet).toHaveAccessibleName(`Edit ${quickGame.name}`);
    expect(within(sheet).getByRole('textbox', { name: 'Name', hidden: true })).toHaveValue(quickGame.name);
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe('GameRow, the layout lint exception for dots over its cover', () => {
  const cover = (game: typeof quickGame) => {
    render(
      <MemoryRouter>
        <FilterProvider>
          <table>
            <tbody>
              <GameRow game={game} isOpen={false} onToggle={() => {}} />
            </tbody>
          </table>
        </FilterProvider>
      </MemoryRouter>,
    );
    return document.querySelector('img')!;
  };

  it('marks the cover when it has pages, as its dots sit over it', () => {
    expect(cover(deckGame).getAttribute('data-lint-ok')).toBe(
      'buried: Jess 2026-12-24 kept the page dots sitting over the box art and its arrows',
    );
  });

  it('leaves a cover with one page unmarked', () => {
    expect(cover(quickGame)).not.toHaveAttribute('data-lint-ok');
  });
});
