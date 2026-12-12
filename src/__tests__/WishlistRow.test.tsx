import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WishlistRow from '../components/WishlistRow';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import type { WishlistItem } from '../data/types';

const testItem: WishlistItem = {
  source: 'curated',
  blurb: '',
  id: 'test-row-game',
  name: 'Row Game',
  desc: 'A row of a game.',
  yt: 'row game review',
  players: '3–8',
  type: 'party',
  min: 3,
  max: 8,
  dur: '20 min',
  mins: 20,
  kw: ['party', 'bluffing'],
  awards: [],
};

type Props = React.ComponentProps<typeof WishlistRow>;

function FilterProbe() {
  const { state } = useFilter();
  return <output>{`${state.duration}|${[...state.keywords].join(',')}`}</output>;
}

function renderRow(overrides: Partial<Props> = {}) {
  const props: Props = {
    item: testItem,
    voteCount: 0,
    voted: false,
    onVote: () => {},
    isOpen: false,
    onToggle: () => {},
    ...overrides,
  };
  return render(
    <MemoryRouter>
      <FilterProvider>
        <table>
          <tbody>
            <WishlistRow {...props} />
          </tbody>
        </table>
        <FilterProbe />
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('WishlistRow', () => {
  afterEach(() => vi.restoreAllMocks());

  it("is the collection's table row: name, players, duration pill, description, tags and vote", () => {
    const { container } = renderRow({ voteCount: 4 });
    const row = container.querySelector('tr.game-row')!;
    expect(row).toHaveAttribute('data-item-id', 'test-row-game');
    expect(row.querySelector('.col-name-wrap .col-name')).toHaveTextContent('Row Game');
    expect(row.querySelector('.mobile-short')).toHaveTextContent('A row of a game.');
    expect(row.querySelector('td.col-players')).toHaveTextContent('3–8');
    expect(row.querySelector('.row-dur')).toHaveTextContent('20 min');
    expect(row.querySelector('td.col-short')).toHaveTextContent('A row of a game.');
    expect(Array.from(row.querySelectorAll('.col-kw .kw-pill')).map((p) => p.textContent)).toEqual([
      'Party',
      'Bluffing',
    ]);
    expect(row.querySelector('.col-vote button')).toHaveTextContent(/^$/);
    expect(row).toHaveTextContent('4');
    expect(row.querySelector('.awards')).toBeNull();
  });

  it('toggles the row on click, but not from the vote button, or the duration pill', () => {
    const onToggle = vi.fn();
    const onVote = vi.fn();
    const { container } = renderRow({ onToggle, onVote });
    fireEvent.click(container.querySelector('tr.game-row')!);
    expect(onToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Vote for Row Game/ }));
    expect(onVote).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('20 min'));
    expect(screen.getByRole('status')).toHaveTextContent('30|');
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('marks an open row and shows the full entry in its pop-up', () => {
    const item = {
      ...testItem,
      img: '/images/wishlist/r.jpg',
      suggestedBy: 'Alex',
      awards: [{ name: "As d'Or", year: 2021, result: 'Winner' }],
    };
    const { container } = renderRow({ item, isOpen: true });
    expect(container.querySelector('tr.game-row')).toHaveClass('open');
    const popup = screen.getByRole('dialog', { name: 'About Row Game' });
    expect(popup.querySelector('img')).toHaveAttribute('src', '/images/wishlist/r.jpg');
    expect(popup).toHaveTextContent('Suggested by Alex');
    expect(popup.querySelector('.row-awards h3')).toHaveTextContent('Awards');
    expect(popup.querySelectorAll('.awards-list li')).toHaveLength(1);
    // The art carries the mark, so no count closes the description.
    expect(container.querySelector('td.col-short .row-badges .awards')).toBeNull();
    expect(screen.getByRole('button', { name: /: 1 win$/ })).toBeInTheDocument();
    expect(within(popup).getByRole('link', { name: 'Open page for Row Game' })).toHaveAttribute(
      'href',
      '/wish/test-row-game',
    );
  });

  it('leaves out the duration pill for an unknown play time and the credit and awards for a curated entry', () => {
    const { container } = renderRow({ item: { ...testItem, dur: '', mins: 0 } });
    expect(container.querySelector('.row-dur')).toBeNull();
    expect(container.querySelector('tr.game-row img')).toBeNull();
    expect(container.querySelector('.row-awards')).toBeNull();
  });

  it('reflects a cast vote and a disabled vote', () => {
    const { unmount } = renderRow({ voted: true, voteCount: 2 });
    expect(screen.getByRole('button', { name: /^Voted for Row Game/ })).toHaveAttribute('aria-pressed', 'true');
    unmount();
    renderRow({ disabled: true });
    expect(screen.getByRole('button', { name: /Vote for/ })).toBeDisabled();
  });

  it('has a labelled button that opens the row once, and shows the pop-up only while open', () => {
    const onToggle = vi.fn();
    const { unmount } = renderRow({ onToggle });
    const opener = screen.getByRole('button', { name: 'More about Row Game' });
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(opener);
    expect(onToggle).toHaveBeenCalledTimes(1);
    unmount();
    renderRow({ isOpen: true });
    expect(screen.getByRole('button', { name: 'More about Row Game' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps Buy and Tutorial out of the pop-up: they are on the game page', () => {
    renderRow({ isOpen: true });
    expect(screen.queryByRole('link', { name: /YouTube|Amazon/ })).toBeNull();
  });
});
