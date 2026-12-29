import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { buttonIn } from './helpers/buttons';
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
const pill = (name: string) => buttonIn(document, (label) => label.startsWith(name));
const sheet = () => screen.queryByLabelText('Filters', { selector: '[role="dialog"]' });

describe('the filter bar as the window narrows and widens', () => {
  // The shorter of the two menu tests comes first, as a file's first draw is several times slower.
  it('carries an open Sort menu into the sheet, and no other menu with it', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Sort'));
    act(() => media.set(true));
    expect(buttonIn(sheet()!, /^Sort/)).toHaveAttribute('aria-expanded', 'true');
    expect(buttonIn(sheet()!, /^Time/)).toHaveAttribute('aria-expanded', 'false');
  });

  it('carries an open Time menu into the sheet that opens by itself, and lets go of it on the way back', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Time'));
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'true');
    act(() => media.set(true));
    expect(buttonIn(sheet()!, /^Time/)).toHaveAttribute('aria-expanded', 'true');
    expect(buttonIn(sheet()!, /^Sort/)).toHaveAttribute('aria-expanded', 'false');
    act(() => media.set(false));
    expect(sheet()).toBeNull();
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'false');
    expect(pill('Sort')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the sheet for the Keywords menu with no menu open in it', () => {
    const media = stubMatchMedia(false);
    renderBar();
    fireEvent.click(pill('Keywords'));
    act(() => media.set(true));
    expect(sheet()).not.toBeNull();
    expect(buttonIn(sheet()!, /^Sort/)).toHaveAttribute('aria-expanded', 'false');
    expect(buttonIn(sheet()!, /^Time/)).toHaveAttribute('aria-expanded', 'false');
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
    fireEvent.click(buttonIn(sheet()!, 'Close Filters'));
    expect(sheet()).toBeNull();
    act(() => media.set(false));
    expect(pill('Time')).toHaveAttribute('aria-expanded', 'false');
  });
});
