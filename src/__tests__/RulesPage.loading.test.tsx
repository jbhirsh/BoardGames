import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { TABBED } from './helpers/tabbed';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// The reader's code never arrives, so the page stays as it is while loading it.
vi.mock('../components/PdfReader', () => new Promise(() => {}));

const page = (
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
);

describe('RulesPage while the cards load', () => {
  it('decides whether to open the Rule Helper only once they are in', async () => {
    stubMatchMedia(false);
    const view = render(
      <CollectionFixture cards={undefined} cardsStatus="loading">
        {page}
      </CollectionFixture>,
    );
    const helper = ['Rule Helper', { selector: '[role="group"]' }] as const;
    expect(screen.queryByLabelText(...helper)).not.toBeInTheDocument();
    view.rerender(<CollectionFixture>{page}</CollectionFixture>);
    // Catan's card asks for a count first, so the helper opens on its own.
    expect(await screen.findByLabelText(...helper)).toBeInTheDocument();
  });
});

describe('RulesPage when the cards fail', () => {
  it('says so in one line, with Try again', async () => {
    stubMatchMedia(false);
    const reload = vi.fn();
    render(
      <CollectionFixture cards={undefined} cardsStatus="failed" reload={reload}>
        {page}
      </CollectionFixture>,
    );
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("Setup and score cards didn't load.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('still opens the Rule Helper once a later ask brings them', async () => {
    stubMatchMedia(false);
    const view = render(
      <CollectionFixture cards={undefined} cardsStatus="failed">
        {page}
      </CollectionFixture>,
    );
    await screen.findByRole('region', { name: /rules$/ });
    view.rerender(<CollectionFixture>{page}</CollectionFixture>);
    expect(await screen.findByRole('group', { name: 'Rule Helper' })).toBeInTheDocument();
  });
});

describe('RulesPage while the rulebook reader loads', () => {
  it("already names the rulebook's region, as the reader will", async () => {
    stubMatchMedia(false);
    render(<CollectionFixture collection={TABBED}>{page}</CollectionFixture>);
    const region = await screen.findByRole('region', { name: /rules$/ });
    expect(region).toHaveTextContent('Loading the rulebook…');
  });
});
