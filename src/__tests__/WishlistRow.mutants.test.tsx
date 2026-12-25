import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WishlistRow from '../components/WishlistRow';
import { FilterProvider } from '../context/FilterContext';
import { GamesFixture } from './helpers/GamesFixture';
import type { WishFamily } from '../hooks/useWishPager';
import type { WishlistItem } from '../data/types';

const base: WishlistItem = {
  source: 'curated',
  blurb: '',
  id: 'needs-row',
  name: 'Dice Row',
  desc: 'More of it.',
  short: 'More of it.',
  yt: 'needs row',
  players: '3–8',
  type: 'party',
  min: 3,
  max: 8,
  dur: '20 min',
  mins: 20,
  kw: [],
  awards: [],
};

function renderRow(item: WishlistItem, family?: WishFamily) {
  return render(
    <MemoryRouter>
      <GamesFixture>
        <FilterProvider>
          <table>
            <tbody>
              <WishlistRow
                item={item}
                family={family}
                voteCount={0}
                voted={false}
                onVote={() => {}}
                isOpen={false}
                onToggle={() => {}}
              />
            </tbody>
          </table>
        </FilterProvider>
      </GamesFixture>
    </MemoryRouter>,
  );
}

const rowText = () => document.querySelector('tr')?.textContent ?? '';

describe('WishlistRow, the base game it needs', () => {
  it('says we already own the base game when we do', () => {
    renderRow({ ...base, expands: 'Catan' });
    expect(rowText()).toContain('More of it. Needs Catan, which you already own.');
  });

  it('only names the base game when we do not own it', () => {
    renderRow({ ...base, expands: 'A Game Nobody Has' });
    expect(rowText()).toContain('More of it. Needs A Game Nobody Has.');
    expect(rowText()).not.toContain('already own');
  });

  it('names no base game for a version, which plays on its own', () => {
    renderRow({ ...base, expands: 'Catan', expandsKind: 'version' });
    expect(rowText()).not.toContain('Needs');
    expect(rowText()).toContain('More of it.');
  });
});

describe('WishlistRow, the layout lint exception for dots over its cover', () => {
  const item = { ...base, img: '/images/dice-row.webp' };
  const cover = () => document.querySelector('img')!;

  it('marks the cover when its family has pages, as its dots sit over it', () => {
    renderRow(item, { pages: [item, { ...item, id: 'more', name: 'More Dice' }], counts: {}, myVotes: new Set() });
    expect(cover().getAttribute('data-lint-ok')).toBe(
      'buried: Jess 2026-12-24 kept the page dots sitting over the box art and its arrows',
    );
  });

  it('leaves a cover with one page unmarked', () => {
    renderRow(item);
    expect(cover()).not.toHaveAttribute('data-lint-ok');
  });
});
