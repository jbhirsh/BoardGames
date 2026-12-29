import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GridView from '../components/GridView';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { SHELF } from './helpers/collection';
import { FEW_GAMES } from './helpers/wishlist';
import { CollectionFixture } from './helpers/GamesFixture';
import { shares } from './helpers/shares';
import { textCounts } from './helpers/textCounts';

function renderGridView(collection = SHELF) {
  return render(
    <MemoryRouter>
      <CollectionFixture collection={collection}>
        <FilterProvider>
          <GridView />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('GridView', () => {
  it.each(shares(SHELF, 6))('renders a game card for each game in a flat grid (part %i)', (_, games) => {
    renderGridView(games);
    const shown = textCounts();
    expect(games.filter((game) => shown.get(game.name) !== 1)).toEqual([]);
    expect(document.querySelector('.games-grid')).toBeInTheDocument();
  });

  it('renders grouped view when sort is group', () => {
    function GroupGridTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SORT', payload: 'group' })}>Set Group</button>
          <GridView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <CollectionFixture collection={FEW_GAMES}>
          <FilterProvider>
            <GroupGridTest />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Set Group'));
    expect(screen.getByText('Social Deduction')).toBeInTheDocument();
  });

  it('shows no-results message when filteredGames is empty', () => {
    function EmptyTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'zzzzzznotfound' })}>Search Empty</button>
          <GridView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <CollectionFixture collection={FEW_GAMES}>
          <FilterProvider>
            <EmptyTest />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Search Empty'));
    expect(screen.getByText('No games match your filters.')).toBeInTheDocument();
  });

  it('Clear filters button restores full game list', () => {
    function EmptyTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'zzzzzznotfound' })}>Search Empty</button>
          <GridView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <CollectionFixture collection={FEW_GAMES}>
          <FilterProvider>
            <EmptyTest />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Search Empty'));
    expect(screen.getByText('No games match your filters.')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Clear filters'));
    expect(screen.queryByText('No games match your filters.')).not.toBeInTheDocument();
    expect(screen.getByText(FEW_GAMES[0].name)).toBeInTheDocument();
  });
});
