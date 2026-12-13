import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import DurationDropdown from '../components/FilterBar/DurationDropdown';
import { PlayersInput } from '../components/FilterBar/FilterOptions';
import SearchChips from '../components/FilterBar/SearchChips';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function PlayersProbe() {
  const { state } = useFilter();
  return <output aria-label="stored players">{state.players}</output>;
}

function wrap(ui: React.ReactNode, url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>{ui}</WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('SearchChips', () => {
  it('lists a chip for each part the search names, in the order typed', () => {
    wrap(<SearchChips />, '/?q=party%204%20players%2060%20min');
    const list = screen.getByRole('list', { name: 'Search understood as' });
    const chips = within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(chips).toEqual(['Party', '4 players', '1 hr']);
  });

  it('says "1 player" for a single player', () => {
    wrap(<SearchChips />, '/?q=1%20player');
    expect(screen.getByRole('listitem')).toHaveTextContent(/^1 player$/);
  });

  it('draws nothing when the search names nothing but a game', () => {
    const { container } = wrap(<SearchChips />, '/?q=catan');
    expect(container).toBeEmptyDOMElement();
  });

  it('draws nothing for an empty search', () => {
    const { container } = wrap(<SearchChips />, '/');
    expect(container).toBeEmptyDOMElement();
  });
});

describe('PlayersInput with a count named in the search', () => {
  it('shows the count, takes no typing, and leaves its pad shut', () => {
    const onOpen = vi.fn();
    wrap(
      <>
        <PlayersInput className="x" onOpen={onOpen} />
        <PlayersProbe />
      </>,
      '/?q=4%20players',
    );
    const input = screen.getByLabelText('Number of players') as HTMLInputElement;
    expect(input).toHaveAttribute('readonly');
    expect(input.value).toBe('4');
    fireEvent.focus(input);
    fireEvent.click(input);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '9' } });
    expect(screen.getByLabelText('stored players')).toHaveTextContent('0');
    expect(input.value).toBe('4');
  });
});

describe('PlayersInput with no count in the search', () => {
  it('is typed in, and opens its pad on focus and on a click', () => {
    const onOpen = vi.fn();
    wrap(
      <>
        <PlayersInput className="x" onOpen={onOpen} />
        <PlayersProbe />
      </>,
      '/?q=party',
    );
    const input = screen.getByLabelText('Number of players') as HTMLInputElement;
    expect(input).not.toHaveAttribute('readonly');
    fireEvent.focus(input);
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(input);
    expect(onOpen).toHaveBeenCalledTimes(2);
    fireEvent.change(input, { target: { value: '3' } });
    expect(screen.getByLabelText('stored players')).toHaveTextContent('3');
  });

  it('takes a click without a pad to open', () => {
    wrap(<PlayersInput className="x" />, '/');
    expect(() => fireEvent.click(screen.getByLabelText('Number of players'))).not.toThrow();
  });
});

describe('DurationDropdown with a time named in the search', () => {
  it('shows that time in the pill, over the budget chosen', () => {
    wrap(<DurationDropdown isOpen={false} onToggle={() => {}} />, '/?q=60%20min&d=30');
    const pill = screen.getByRole('button', { name: /Time/ });
    expect(within(pill).getByText('1 hr')).toBeInTheDocument();
    expect(within(pill).queryByText('30 min')).toBeNull();
    expect(within(pill).queryByText('Any')).toBeNull();
  });
});
