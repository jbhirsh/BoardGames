import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';
import { stubMatchMedia } from './helpers/stubMatchMedia';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderBar() {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <FilterBar />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}
const pill = (name: string) => screen.getByRole('button', { name: (n) => n.startsWith(name) });
const sheet = () => screen.queryByRole('dialog', { name: 'Filters' });

describe('the filter bar as the window narrows and widens', () => {
  it('carries an open Time or Sort menu into the sheet that opens by itself, and lets go of it on the way back', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Time'));
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'true');
    act(() => media.set(true));
    expect(within(sheet()!).getByRole('button', { name: /^Time/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(sheet()!).getByRole('button', { name: /^Sort/ })).toHaveAttribute('aria-expanded', 'false');
    act(() => media.set(false));
    expect(sheet()).toBeNull();
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'false');
    expect(pill('Sort')).toHaveAttribute('aria-expanded', 'false');
  });

  it('carries the Sort menu too, and no other menu with it', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Sort'));
    act(() => media.set(true));
    expect(within(sheet()!).getByRole('button', { name: /^Sort/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(sheet()!).getByRole('button', { name: /^Time/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the sheet for the Keywords menu with no menu open in it', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Keywords'));
    act(() => media.set(true));
    expect(sheet()).not.toBeNull();
    expect(within(sheet()!).getByRole('button', { name: /^Sort/ })).toHaveAttribute('aria-expanded', 'false');
    expect(within(sheet()!).getByRole('button', { name: /^Time/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens no sheet when nothing was open, and forgets what was open once it widens', () => {
    const media = stubMatchMedia(false);
    renderBar();
    act(() => media.set(true));
    expect(sheet()).toBeNull();
    act(() => media.set(false));
    fireEvent.click(pill('Time'));
    act(() => media.set(true));
    expect(sheet()).not.toBeNull();
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Close Filters' }));
    expect(sheet()).toBeNull();
    act(() => media.set(false));
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'false');
  });
});
