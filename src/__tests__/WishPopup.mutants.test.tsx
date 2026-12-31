import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AuthContext } from '../context/authContextValue';
import { MemoryRouter } from 'react-router';
import WishPopup from '../components/WishPopup';
import { FilterProvider } from '../context/FilterContext';
import type { WishlistItem } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { loaded } from './helpers/loaded';
// Loaded with the file, as the pencil's tests are not about its load.
import '../components/EditGameSheet';

const base: WishlistItem = {
  source: 'curated',
  blurb: '',
  id: 'root',
  name: 'Root',
  desc: 'Woodland war.',
  yt: 'root review',
  players: '2–4',
  type: 'strategy',
  min: 2,
  max: 4,
  dur: '60 min',
  mins: 60,
  kw: ['strategy'],
  awards: [],
};
const riverfolk: WishlistItem = { ...base, id: 'root-riverfolk', name: 'Root: The Riverfolk' };

function renderPopup(over: Partial<React.ComponentProps<typeof WishPopup>> = {}) {
  render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishPopup item={base} voteCount={3} voted={false} onVote={vi.fn()} onClose={vi.fn()} {...over} />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('WishPopup, exactly', () => {
  it('says an expansion’s base game is owned only when it is', () => {
    const owned = SHELF[0].name;
    renderPopup({ item: { ...base, expands: owned } });
    expect(screen.getByRole('dialog')).toHaveTextContent(`Needs ${owned}, which you already own.`);
    cleanup();
    renderPopup({ item: { ...base, expands: 'A Game Nobody Owns' } });
    expect(screen.getByRole('dialog')).toHaveTextContent('Needs A Game Nobody Owns.');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('already own');
  });

  it('tags an expansion in a family with its kind, and nothing else', () => {
    const family = (head: WishlistItem) => ({ pages: [head, riverfolk], counts: {}, myVotes: new Set<string>() });
    const exp = { ...base, expands: 'Catan' };
    renderPopup({ item: exp, family: family(exp) });
    expect(screen.getByText('expansion')).toBeInTheDocument();
    cleanup();
    const ver = { ...base, expands: 'Catan', expandsKind: 'version' as const };
    renderPopup({ item: ver, family: family(ver) });
    expect(screen.getByText('version')).toBeInTheDocument();
    cleanup();
    renderPopup({ family: family(base) });
    expect(document.querySelector('.uppercase')).toBeNull();
    cleanup();
    renderPopup({ item: { ...base, expands: 'Catan' } });
    expect(document.querySelector('.uppercase')).toBeNull();
  });
});

describe('WishPopup, an expansion', () => {
  const tiles = () => screen.queryAllByRole('listitem').map((li) => li.textContent);
  const exp = { ...base, expands: 'Catan' };

  it('says so as its first tile', () => {
    renderPopup({ item: exp });
    expect(tiles()[0]).toBe('Expansion');
  });

  it('leaves it to the title’s tag in a family', () => {
    renderPopup({ item: exp, family: { pages: [exp, riverfolk], counts: {}, myVotes: new Set<string>() } });
    expect(screen.getByText('expansion')).toBeInTheDocument();
    expect(tiles()).not.toContain('Expansion');
  });
});

describe('WishPopup, the owner’s pencil', () => {
  it('opens the edit sheet for the very game the pop-up shows', async () => {
    render(
      <MemoryRouter>
        <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
          <CollectionFixture>
            <FilterProvider>
              <WishPopup
                item={{ ...base, img: '/art/root.webp' }}
                voteCount={3}
                voted={false}
                onVote={vi.fn()}
                onClose={vi.fn()}
              />
            </FilterProvider>
          </CollectionFixture>
        </AuthContext.Provider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Root');
  });
});
