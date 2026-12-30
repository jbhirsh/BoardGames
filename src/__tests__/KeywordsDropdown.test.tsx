import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import KeywordsDropdown from '../components/FilterBar/KeywordsDropdown';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function renderPill(props: Partial<Parameters<typeof KeywordsDropdown>[0]> = {}, url = '/') {
  const onToggle = vi.fn();
  render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <KeywordsDropdown isOpen={false} onToggle={onToggle} {...props} />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
  return { onToggle, pill: screen.getByRole('button', { name: /Keywords/ }) };
}

describe('KeywordsDropdown', () => {
  it('says Any, to a screen reader only, while no keyword is chosen', () => {
    const { pill } = renderPill();
    expect(pill).toHaveAccessibleName('Keywords Any');
    const any = within(pill).getByText('Any');
    expect(any).toHaveClass('sr-only');
    expect(pill.textContent).toBe('Keywords Any');
    const value = any.parentElement!;
    expect(value.tagName).toBe('B');
    expect(value).toHaveClass('font-semibold', 'text-blue');
    expect(value).not.toHaveClass('ml-3');
    expect(within(pill).getByText('Keywords')).toHaveClass('font-semibold', 'text-text');
  });

  it('counts one keyword in the singular and several in the plural, as a light circle', () => {
    const one = renderPill({}, '/?k=word');
    expect(one.pill).toHaveAccessibleName('Keywords 1 keyword');
    const circle = one.pill.querySelector('[aria-hidden="true"].rounded-full')!;
    expect(circle).toHaveTextContent('1');
    expect(circle.parentElement).toHaveClass('text-blue');
    expect(within(one.pill).queryByText('Any')).toBeNull();
  });

  it('counts several keywords in the plural', () => {
    const { pill } = renderPill({}, '/?k=word,party,team');
    expect(pill).toHaveAccessibleName('Keywords 3 keywords');
    expect(pill.querySelector('[aria-hidden="true"].rounded-full')).toHaveTextContent('3');
  });

  it('shows its caret as a chosen value and is never styled active', () => {
    const { pill } = renderPill();
    expect(pill.querySelector('svg')).toHaveClass('text-blue');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    expect(pill).not.toHaveClass('active');
  });

  it('is not styled active even with keywords chosen', () => {
    const { pill } = renderPill({}, '/?k=word,party');
    expect(pill).toHaveAccessibleName('Keywords 2 keywords');
    expect(pill).not.toHaveClass('active');
  });

  it('asks to open or close when pressed', () => {
    const { pill, onToggle } = renderPill();
    pill.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('keeps its panel shut until it is open', () => {
    renderPill();
    expect(document.querySelector('[data-dd="keywords"]')).toBeNull();
  });

  it('opens a panel with a Keywords heading, the match-all switch and the three groups', () => {
    renderPill({ isOpen: true });
    const panel = document.querySelector('[data-dd="keywords"]') as HTMLElement;
    expect(within(panel).getByText('Keywords', { selector: 'span.uppercase' })).toBeInTheDocument();
    expect(within(panel).getByRole('switch', { name: 'Match all filters' })).toBeInTheDocument();
    for (const title of ['Play style', 'Game type', 'Good for']) {
      expect(within(panel).getByRole('group', { name: title })).toBeInTheDocument();
    }
    expect(panel.firstElementChild).toHaveClass('p-4');
  });

  it('hangs a panel about as wide as its choices from the right edge unless the caller lays it out', () => {
    renderPill({ isOpen: true });
    expect(document.querySelector('[data-dd="keywords"]')).toHaveClass('right-0', 'w-156', 'max-w-[calc(100vw-2rem)]');
  });

  it("takes the caller's panel and wrapper classes, and fills its row on request", () => {
    const { pill } = renderPill({ isOpen: true, panelClass: 'left-0', className: 'flex-1', fill: true });
    const panel = document.querySelector('[data-dd="keywords"]')!;
    expect(panel).toHaveClass('left-0');
    expect(panel).not.toHaveClass('w-156');
    expect(pill.parentElement).toHaveClass('flex-1');
    expect(pill.parentElement).not.toHaveClass('shrink-0');
    expect(pill).toHaveClass('w-full', 'justify-center');
    expect(pill).toHaveAttribute('aria-expanded', 'true');
  });
});
