import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import WishPageLink from '../components/WishPageLink';
import { FROM_LIST } from '../utils/fromList';

function Where() {
  const location = useLocation();
  const { pathname } = location;
  const state = location.state as unknown;
  return <output>{`${pathname}|${state === FROM_LIST}`}</output>;
}

describe('WishPageLink', () => {
  it("is a link named for the game that goes to the game's own page", () => {
    render(
      <MemoryRouter>
        <WishPageLink id="wyrmspan" name="Wyrmspan" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Open page for Wyrmspan' })).toHaveAttribute('href', '/wish/wyrmspan');
  });

  it("carries the list's state so the page's Back returns to the list", () => {
    render(
      <MemoryRouter>
        <WishPageLink id="wyrmspan" name="Wyrmspan" />
        <Where />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('link'));
    expect(screen.getByRole('status')).toHaveTextContent('/wish/wyrmspan|true');
  });

  it('opens its page without also opening the row or card it sits on', () => {
    const onRow = vi.fn();
    render(
      <MemoryRouter>
        <div role="button" tabIndex={0} onClick={onRow} onKeyDown={onRow}>
          <WishPageLink id="wyrmspan" name="Wyrmspan" />
        </div>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('link'));
    expect(onRow).not.toHaveBeenCalled();
  });

  it('draws its arrow', () => {
    render(
      <MemoryRouter>
        <WishPageLink id="wyrmspan" name="Wyrmspan" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link').querySelector('svg')).not.toBeNull();
  });
});
