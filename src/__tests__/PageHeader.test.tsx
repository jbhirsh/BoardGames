import { describe, it, expect } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import PageHeader from '../components/PageHeader';
import { renderRouted } from './routed';

const CATAN = { img: '/images/catan.webp', name: 'Catan' };

/** The header's structure as class names, in order: what the loading fallback has to match. */
const shape = (header: HTMLElement) =>
  [...header.querySelectorAll('*')]
    .filter(
      (el) =>
        el.className &&
        typeof el.className === 'string' &&
        !el.classList.contains('skeleton-text') &&
        !el.classList.contains('sr-only'),
    )
    .map((el) => el.className);

describe('PageHeader', () => {
  it('leaves 32px under the header, and 16px when a card follows that belongs to it', () => {
    renderRouted(<PageHeader title="Catan" desc="" art={CATAN} />);
    expect(screen.getByRole('banner')).toHaveClass('mb-8');
    cleanup();
    renderRouted(<PageHeader tight title="Catan" desc="" art={CATAN} />);
    expect(screen.getByRole('banner')).toHaveClass('mb-4');
  });

  it('stacks and centres the header for a wishlist game: the art large above the title, the children below', () => {
    renderRouted(
      <PageHeader stacked title="Splendor" desc={<span>2–4 · 30 min</span>} art={CATAN}>
        <button type="button">Vote</button>
      </PageHeader>,
    );
    const header = document.querySelector('header') as HTMLElement;
    const row = header.querySelector('.rules-title-row')!;
    expect(row).toHaveClass('flex-col', 'items-center', 'text-center');
    expect(screen.getByAltText('Catan box art')).toHaveClass('size-40');
    expect(header.querySelector('.rules-game-desc')).toHaveTextContent('2–4 · 30 min');
    expect(screen.getByRole('button', { name: 'Vote' })).toBeInTheDocument();
  });

  it('keeps the art beside the title when not stacked', () => {
    renderRouted(<PageHeader title="Score Calculator" desc="Catan" art={CATAN} />);
    expect((document.querySelector('header') as HTMLElement).querySelector('.rules-title-row')).not.toHaveClass(
      'flex-col',
    );
  });

  it("shows the game's box art, the page's heading and the line under it, leaving Back to the frame", () => {
    renderRouted(<PageHeader title="Score Calculator" desc="Catan" art={CATAN} />);
    const header = document.querySelector('header') as HTMLElement;
    // PageFrame draws Back, outside the page's loading boundary.
    expect(screen.queryByRole('link')).toBeNull();
    expect(header).not.toHaveAttribute('aria-busy');
    expect(screen.getByAltText('Catan box art')).toHaveAttribute('src', '/images/catan.webp');
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toHaveClass('rules-game-name');
    expect(header.querySelector('.rules-game-desc')).toHaveTextContent('Catan');
    expect(header.querySelector('.rules-title-row')).not.toHaveAttribute('aria-hidden');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it("puts the page's buttons in the title row, after the title", () => {
    renderRouted(
      <PageHeader title="Catan" desc="Rules" art={CATAN}>
        <button type="button">Ask</button>
      </PageHeader>,
    );
    const row = (document.querySelector('header') as HTMLElement).querySelector('.rules-title-row')!;
    expect(row.lastElementChild).toBe(screen.getByRole('button', { name: 'Ask' }));
  });

  it('leaves out the box art when the page has none', () => {
    renderRouted(<PageHeader title="Owner sign-in" desc="Owner only" />);
    expect((document.querySelector('header') as HTMLElement).querySelector('.rules-box-art')).toBeNull();
  });

  it('while loading, draws the same header in grey bars, hidden from screen readers', () => {
    renderRouted(<PageHeader title="Score Calculator" desc="Catan" art={CATAN} />);
    const loaded = shape(document.querySelector('header') as HTMLElement);
    cleanup();

    renderRouted(<PageHeader title="Score Calculator" desc="Catan" art loading />);
    const header = document.querySelector('header') as HTMLElement;
    expect(shape(header)).toEqual(loaded);
    expect([...header.querySelectorAll('.skeleton-text')].map((bar) => bar.textContent)).toEqual([
      'Score Calculator',
      'Catan',
    ]);
    expect(header.querySelector('.rules-title-row')).toHaveAttribute('aria-hidden', 'true');
    // Its one heading is the page's, unseen, so the page never has none while it loads.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Loading…');
    expect(header.querySelector('.rules-title-row')?.querySelector('h1')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(header).toHaveAttribute('aria-busy', 'true');
  });

  it("while loading, holds the art's place with a grey box even when given the game", () => {
    renderRouted(<PageHeader title="Catan" desc="Rules" art={CATAN} loading />);
    expect((document.querySelector('header') as HTMLElement).querySelector('div.rules-box-art')).not.toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('is as wide as the page by default, and keeps its title row narrow when asked', () => {
    renderRouted(<PageHeader title="Poll" desc="Closed" art={false} />);
    const row = () => (document.querySelector('header') as HTMLElement).querySelector('.rules-title-row')!;
    expect(row()).not.toHaveClass('mx-auto', 'max-w-110');
    cleanup();
    renderRouted(<PageHeader title="Poll" desc="Closed" art={false} narrow />);
    expect(row()).toHaveClass('mx-auto', 'max-w-110');
  });

  it('places a game header’s line beside the art on the phone grid, under the title, keeping its own classes', () => {
    renderRouted(<PageHeader title="Catan" desc="Trade and build" art={CATAN} pills={<span>2–4</span>} />);
    const desc = screen.getByText('Trade and build');
    expect(desc).toHaveClass('text-text2', 'max-sm:col-start-2', 'max-sm:row-start-2');
  });
});
