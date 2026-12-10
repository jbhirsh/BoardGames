import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { FilterProvider } from '../context/FilterContext';
import { PlayersInput } from '../components/FilterBar/FilterOptions';

afterEach(cleanup);

describe('PlayersInput', () => {
  it('selects what is in the field when it gets focus, and opens its pad', () => {
    const onOpen = vi.fn();
    render(
      <MemoryRouter initialEntries={['/?players=4']}>
        <FilterProvider>
          <PlayersInput className="x" onOpen={onOpen} />
        </FilterProvider>
      </MemoryRouter>,
    );
    const input = screen.getByLabelText('Number of players') as HTMLInputElement;
    const select = vi.spyOn(input, 'select');
    fireEvent.focus(input);
    expect(select).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
