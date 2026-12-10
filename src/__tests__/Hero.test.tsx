import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Hero from '../components/Hero';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';

function renderHero(want = false) {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <Hero want={want} />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('Hero', () => {
  it('renders the title', () => {
    renderHero();
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toBeInTheDocument();
    expect(heading.textContent).toContain('Game');
    expect(heading.textContent).toContain('Room');
  });

  it('has no subtitle on the collection', () => {
    renderHero();
    expect(screen.queryByText(/What fits|games,/)).not.toBeInTheDocument();
    expect(document.querySelector('header p')).toBeNull();
  });

  it("turns the covers to the wishlist's when the toggle is on want, the title staying put", () => {
    renderHero(true);
    expect(document.querySelector('header p')).toBeNull();
    // The title stays put; the covers turn to the wishlist's.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Our Game Room');
    expect(screen.getByRole('list', { name: 'Wishlist covers' })).toBeInTheDocument();
  });

  it("shows the collection's covers under the subtitle", () => {
    renderHero();
    expect(screen.getByRole('list', { name: 'Collection covers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause cover carousel' })).toBeInTheDocument();
  });

  it('leaves picking and the list switch to the collection header', () => {
    renderHero();
    expect(screen.queryByRole('button', { name: /Pick for us/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Browse all|we want/)).not.toBeInTheDocument();
  });

  it('no longer renders the inert stat strip', () => {
    const { container } = renderHero();
    expect(container.querySelector('.hero-stats')).toBeNull();
    expect(container.querySelector('.hero-eyebrow')).toBeNull();
    expect(screen.queryByText('Player Range')).not.toBeInTheDocument();
  });
});
