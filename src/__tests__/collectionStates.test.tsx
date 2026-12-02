import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ReactNode } from 'react';
import Hero from '../components/Hero';
import GameCollection from '../components/GameCollection';
import FilterSheet from '../components/FilterBar/FilterSheet';
import { KeywordOptions } from '../components/FilterBar/FilterOptions';
import ExpansionTag from '../components/ExpansionTag';
import RulesPage from '../components/RulesPage';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import WordCheckerPage from '../components/WordCheckerPage';
import PageFrame from '../components/PageFrame';
import { RulesFallback } from '../components/RouteFallback';
import { FilterProvider } from '../context/FilterContext';
import type { GamesData } from '../context/gamesContextValue';
import { opensRulesPage } from '../utils/subPages';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';
import { FAILED, LOADING, SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// Each screen that reads the collection, while the games query is out
// (LOADING), and with no answer at all (FAILED), as #376's plan (e) has them.

function home(games: Partial<GamesData>, children: ReactNode, url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture {...games}>
        <FilterProvider>
          <WishlistFixture>{children}</WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

function page(games: Partial<GamesData>, path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CollectionFixture {...games}>
        <Routes>
          <Route
            path="/rules/:slug/:part?"
            element={
              <PageFrame fallback={<RulesFallback />} opens={({ slug }, g) => opensRulesPage(slug, g)}>
                <FilterProvider>
                  <RulesPage />
                </FilterProvider>
              </PageFrame>
            }
          />
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
          <Route path="/word-checker" element={<WordCheckerPage />} />
        </Routes>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

const back = () => screen.queryByRole('link', { name: /Back to The Game Room/ });

describe('the home page without the collection', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks its question without numbers in the hero, loading or failed, and with them once in', () => {
    for (const games of [LOADING, FAILED]) {
      const { unmount } = home(games, <Hero want={false} />);
      expect(screen.getByText('What fits tonight?')).toBeInTheDocument();
      // An empty row of covers, its list still there.
      expect(within(screen.getByRole('list', { name: 'Collection covers' })).queryAllByRole('button')).toEqual([]);
      unmount();
    }
    home({}, <Hero want={false} />);
    expect(
      screen.getByText(new RegExp(`^${SHELF.length} games, .+ to .+\\. What fits tonight\\?$`)),
    ).toBeInTheDocument();
  });

  it('shows grey cards in the grid and grey rows in the list while loading, with no count, Pick or Coming Soon', () => {
    const { unmount } = home(LOADING, <GameCollection />, '/?v=grid');
    const cards = screen.getByLabelText('Loading the collection');
    expect(cards).toHaveAttribute('aria-busy', 'true');
    expect(cards.querySelectorAll('.h-56.animate-pulse')).toHaveLength(6);
    expect(screen.queryByText(/^\d+ games?$/)).not.toBeInTheDocument();
    expect(screen.queryByText('No games match your filters.')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Coming Soon' })).not.toBeInTheDocument();
    const pick = screen.getByRole('button', { name: 'Pick for us' });
    expect(pick).toBeDisabled();
    // Nothing to blame on the filters yet.
    expect(pick).not.toHaveAttribute('title');
    unmount();

    home(LOADING, <GameCollection />);
    const rows = screen.getByLabelText('Loading the collection');
    expect(rows.querySelectorAll('.h-16.animate-pulse')).toHaveLength(8);
  });

  it('says the collection didn\'t load, never "0 games", and asks again from Try again', () => {
    const reload = vi.fn();
    home({ ...FAILED, reload }, <GameCollection />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent("The collection didn't load. Check your connection and try again.");
    expect(screen.queryByText(/0 games/)).not.toBeInTheDocument();
    expect(screen.queryByText('No games match your filters.')).not.toBeInTheDocument();
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('counts the games once the collection is in', () => {
    home({}, <GameCollection />);
    expect(screen.getByText(`${SHELF.length} games`)).toBeInTheDocument();
    expect(screen.queryByLabelText('Loading the collection')).not.toBeInTheDocument();
  });

  it("leaves the keywords' counts off, and the filter sheet's number, until the collection is in", () => {
    stubMatchMedia(true);
    const { unmount } = home(LOADING, <FilterSheet />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(sheet).getByRole('button', { name: 'Show games' })).toBeInTheDocument();
    expect(sheet.querySelector('.dd-opt-ct')).toBeNull();
    unmount();

    // The wishlist's are its own, there as before.
    home(LOADING, <KeywordOptions />, '/?c=want');
    expect(document.querySelector('.dd-opt-ct')).not.toBeNull();
  });

  it('marks an expansion "(owned)" only once the collection says its base game is ours', () => {
    const { unmount } = home(LOADING, <ExpansionTag base="Catan" />);
    expect(screen.getByText('Expansion for Catan')).not.toHaveTextContent('(owned)');
    unmount();
    home({}, <ExpansionTag base="Catan" />);
    expect(screen.getByText(/Expansion for Catan/)).toHaveTextContent('Expansion for Catan (owned)');
  });
});

describe('the sub-pages without the collection', () => {
  it('waits on a rules page behind the grey header, in its frame, never saying "not found" before the answer', () => {
    page(LOADING, '/rules/catan');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(back()).toHaveAttribute('href', '/');
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
  });

  it('waits on an address that is no game too, until the answer says so', () => {
    const { unmount } = page(LOADING, '/rules/nope');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('heading', { name: 'Game not found' })).not.toBeInTheDocument();
    unmount();
    page({}, '/rules/nope');
    expect(screen.getByRole('heading', { level: 1, name: 'Game not found' })).toBeInTheDocument();
    // A page that opens nothing has no frame.
    expect(back()).toBeNull();
  });

  it("says the rules didn't load, with Try again, when no answer came", () => {
    const reload = vi.fn();
    page({ ...FAILED, reload }, '/rules/catan');
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent("The rules didn't load. Check your connection and try again.");
    expect(back()).toHaveAttribute('href', '/');
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('runs a score pad with no answer: its header grey while loading, named from the pad if none comes', () => {
    const { unmount } = page(LOADING, '/score/7-wonders');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getAllByRole('spinbutton').length).toBeGreaterThan(0);
    unmount();

    page(FAILED, '/score/card-deck/hearts');
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toBeInTheDocument();
    expect(screen.getByText('Hearts')).toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toBeInTheDocument();
    expect(document.title).toBe('Hearts score · The Game Room');
  });

  it('runs the word checker with no answer: its header grey while the answer is out, naming the game once there is none', () => {
    const { unmount } = page(LOADING, '/word-checker');
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    unmount();
    const failed = page(FAILED, '/word-checker');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Word Checker' })).toBeInTheDocument();
    expect(screen.getByText('Bananagrams')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    failed.unmount();
    page({}, '/word-checker');
    expect(screen.getByRole('heading', { level: 1, name: 'Word Checker' })).toBeInTheDocument();
    expect(screen.getByText('Bananagrams')).toBeInTheDocument();
  });
});
