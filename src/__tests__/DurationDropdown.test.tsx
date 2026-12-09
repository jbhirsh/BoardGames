import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import DurationDropdown from '../components/FilterBar/DurationDropdown';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function renderPill(props: Partial<Parameters<typeof DurationDropdown>[0]> = {}, url = '/') {
  const onToggle = vi.fn();
  render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <DurationDropdown isOpen={false} onToggle={onToggle} {...props} />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
  return { onToggle, pill: screen.getByRole('button', { name: /Time/ }) };
}

describe('DurationDropdown', () => {
  it('says Any, set apart from the word, while no time is chosen', () => {
    const { pill } = renderPill();
    expect(within(pill).getByText('Time')).toHaveClass('font-semibold', 'text-text');
    expect(within(pill).getByText('Any')).toHaveClass('ml-3', 'font-semibold', 'text-blue');
    expect(pill.querySelector('svg[viewBox="0 0 12 12"]')).toHaveClass('text-blue');
  });

  it('shows the chosen budget in minutes, with its icon, in place of Any', () => {
    const { pill } = renderPill({}, '/?d=30');
    expect(pill).not.toHaveClass('active');
    expect(within(pill).queryByText('Any')).toBeNull();
    const value = within(pill).getByText('30 min');
    expect(value).toHaveClass('ml-3', 'text-blue');
    expect(value.querySelector('svg')).not.toBeNull();
  });

  it('is never styled active, and asks to open when pressed', () => {
    const { pill, onToggle } = renderPill();
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    pill.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('lists the time options in its open panel', () => {
    renderPill({ isOpen: true });
    expect(screen.getByRole('radio', { name: 'Any' })).toBeInTheDocument();
  });
});
