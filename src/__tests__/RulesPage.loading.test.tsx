import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { TABBED } from './helpers/tabbed';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The reader's code never arrives, so the page stays as it is while loading it.
vi.mock('../components/PdfReader', () => new Promise(() => {}));

describe('RulesPage while the rulebook reader loads', () => {
  it("already names the rulebook's region, as the reader will", async () => {
    stubMatchMedia(false);
    render(
      <CollectionFixture collection={TABBED}>
        <MemoryRouter initialEntries={['/rules/catan']}>
          <Routes>
            <Route
              path="/rules/:slug/:part?"
              element={
                <FilterProvider>
                  <RulesPage />
                </FilterProvider>
              }
            />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );
    const region = await screen.findByRole('region', { name: /rules$/ });
    expect(region).toHaveTextContent('Loading the rulebook…');
  });
});
