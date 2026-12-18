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
    // Closed: its outline is the field colour, which it keeps on hover, and no open ring is drawn.
    expect(label).toHaveClass('border-field');
    expect(label).not.toHaveClass('border-border2');
    expect(label).not.toHaveClass('hover:border-border-hover');
    expect(label).not.toHaveClass('shadow-[0_0_0_3px_var(--color-blue-bg2)]');
  });
});
