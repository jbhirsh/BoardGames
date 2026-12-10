import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WishlistRow from '../components/WishlistRow';
import { FilterProvider } from '../context/FilterContext';
import { GamesFixture } from './helpers/GamesFixture';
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

function renderRow(item: WishlistItem) {
  return render(
    <MemoryRouter>
      <GamesFixture>
        <FilterProvider>
          <table>
            <tbody>
              <WishlistRow
                item={item}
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
