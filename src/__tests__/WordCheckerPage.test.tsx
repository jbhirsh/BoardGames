import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WordCheckerPage from '../components/WordCheckerPage';
import { CollectionFixture } from './helpers/GamesFixture';

function renderPage() {
  return render(
    <CollectionFixture>
      <MemoryRouter>
        <WordCheckerPage />
      </MemoryRouter>
    </CollectionFixture>,
  );
}

describe('WordCheckerPage', () => {
  it('waits in grey for its header while the games answer is out, and names the game once there is none', () => {
    const { unmount } = render(
      <CollectionFixture collection={[]} comingSoon={[]} collectionStatus="loading">
        <MemoryRouter>
          <WordCheckerPage />
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.queryByText('Bananagrams')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeInTheDocument();
    unmount();
    render(
      <CollectionFixture collection={[]} comingSoon={[]} collectionStatus="failed">
        <MemoryRouter>
          <WordCheckerPage />
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect(screen.getByText('Bananagrams')).toBeInTheDocument();
    expect(screen.queryByText('Loading')).not.toBeInTheDocument();
  });

  it('renders the page title', () => {
    renderPage();
    expect(screen.getByText('Word Checker')).toBeInTheDocument();
  });

  it('renders the Bananagrams game name', () => {
    renderPage();
    expect(screen.getByText('Bananagrams')).toBeInTheDocument();
  });

  it('renders the Bananagrams box art', () => {
    renderPage();
    const img = screen.getByAltText('Bananagrams box art');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', '/art/bananagrams.webp');
  });

  it('renders the word checker input', () => {
    renderPage();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeInTheDocument();
  });

  it('renders the check button', () => {
    renderPage();
    expect(screen.getByText('Check')).toBeInTheDocument();
  });
  it('leaves out the box art when there is no game to take it from', () => {
    render(
      <CollectionFixture collection={[]} comingSoon={[]} collectionStatus="failed">
        <MemoryRouter>
          <WordCheckerPage />
        </MemoryRouter>
      </CollectionFixture>,
    );
    expect((document.querySelector('header') as HTMLElement).querySelector('.rules-box-art')).toBeNull();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
