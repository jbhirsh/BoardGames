import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { DurationOptions, SortOptions } from '../components/FilterBar/FilterOptions';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function wrap(ui: React.ReactNode) {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>{ui}</WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe.each([
  ['DurationOptions', DurationOptions, 'Time available'],
  ['SortOptions', SortOptions, 'Sort'],
] as const)('%s', (_name, Options, label) => {
  const last = () => {
    const radios = screen.getAllByRole('radio');
    return radios[radios.length - 1]!;
  };

  it('tells its caller a choice was made, when it has one', () => {
    const onPicked = vi.fn();
    wrap(<Options onPicked={onPicked} />);
    expect(screen.getByRole('radiogroup', { name: label })).toBeInTheDocument();
    fireEvent.click(last());
    expect(onPicked).toHaveBeenCalledTimes(1);
  });

  it('makes the choice without a caller to tell', () => {
    wrap(<Options />);
    fireEvent.click(last());
    expect(last()).toBeChecked();
  });
});
