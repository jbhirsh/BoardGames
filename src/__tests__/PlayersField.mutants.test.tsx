import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import PlayersField from '../components/FilterBar/PlayersField';
import { FilterProvider } from '../context/FilterContext';

describe('PlayersField, exactly', () => {
  it('is never marked as a filter in play, even with a count set', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/?p=3']}>
        <FilterProvider>
          <PlayersField />
        </FilterProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('textbox', { name: 'Number of players' })).toHaveValue('3');
    const label = container.querySelector('label')!;
    expect(label).not.toHaveClass('active');
    expect(label).not.toHaveClass('bg-blue-bg');
    expect(label).toHaveClass('bg-surface');
  });
});
