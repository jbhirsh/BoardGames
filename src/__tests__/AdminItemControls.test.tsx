import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import AdminItemControls from '../components/AdminItemControls';
import { AuthContext } from '../context/authContextValue';
import { WishlistContext } from '../context/wishlistContextValue';
import type { WishlistItem } from '../data/types';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

const item: WishlistItem = {
  id: 'sug-1',
  name: 'Root',
  desc: 'Woodland war. “Mean fun”',
  blurb: 'Woodland war.',
  yt: '',
  players: '2–4',
  min: 2,
  max: 4,
  dur: '90 min',
  mins: 90,
  kw: ['strategy'],
  type: 'suggested',
  awards: [],
  suggestedBy: 'Alex',
  source: 'friend',
};

function renderControls(over: Partial<WishlistItem> = {}, admin = true, compact?: boolean) {
  const reload = vi.fn();
  const auth = { admin, loaded: true, refresh: vi.fn(async () => {}) };
  const { container } = render(
    <AuthContext.Provider value={auth}>
      <WishlistContext.Provider value={{ items: [], loaded: true, failed: false, reload }}>
        <AdminItemControls item={{ ...item, ...over }} compact={compact} />
      </WishlistContext.Provider>
    </AuthContext.Provider>,
  );
  return { reload, container };
}

/** The last operation sent: its name and variables. */
const lastSent = (spy: ReturnType<typeof stubGraphql>) => {
  const op = operations(spy).at(-1);
  return { op: op?.operationName, variables: op?.variables };
};

describe('AdminItemControls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('spaces its buttons 12px apart on a phone, for a 44px tap each, and 6px from `sm` up', () => {
    renderControls();
    const row = screen.getByRole('button', { name: `Edit ${item.name}` }).parentElement!;
    expect(row).toHaveClass('gap-3', 'sm:gap-1.5');
    for (const name of [`Edit ${item.name}`, `Remove ${item.name}`]) {
      expect(screen.getByRole('button', { name })).not.toHaveClass('sm:size-7');
    }
  });

  it('draws its buttons 28px and 4px apart from `sm` up in a footer too narrow for them, and never on a phone', () => {
    renderControls({}, true, true);
    const row = screen.getByRole('button', { name: `Edit ${item.name}` }).parentElement!;
    expect(row).toHaveClass('gap-3', 'sm:gap-1');
    expect(row).not.toHaveClass('sm:gap-1.5');
    for (const name of [`Edit ${item.name}`, `Remove ${item.name}`]) {
      expect(screen.getByRole('button', { name })).toHaveClass('sm:size-7', 'size-8');
    }
  });

  it('renders nothing when not signed in, and a pencil and a bin, named in full, for any entry', () => {
    expect(renderControls({}, false).container).toBeEmptyDOMElement();
    renderControls({ source: 'curated', name: 'SETI: Search for Extraterrestrial Intelligence' });
    for (const name of [
      'Edit SETI: Search for Extraterrestrial Intelligence',
      'Remove SETI: Search for Extraterrestrial Intelligence',
    ]) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('title', name);
    }
    // One sheet edits and moves the game now: there is no separate We bought it.
    expect(screen.queryByRole('button', { name: /We bought/ })).not.toBeInTheDocument();
  });

  it('opens the one edit sheet, from the entry as it is now, and closes it', () => {
    renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const sheet = screen.getByRole('dialog', { name: 'Edit Root' });
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Root');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before removing, then removes it and reloads', async () => {
    const spy = stubGraphql({ RemoveGame: () => ({ removeGame: true }) });
    const { reload } = renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    const confirm = screen.getByRole('group', { name: 'Remove Root?' });
    // The bin names the question it opened.
    expect(screen.getByRole('button', { name: 'Remove Root' })).toHaveAttribute('aria-controls', confirm.id);
    expect(confirm.id).not.toBe('');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('button', { name: 'Remove Root' })).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(lastSent(spy)).toEqual({ op: 'RemoveGame', variables: { id: 'sug-1' } });
  });

  it('reports a failed removal', async () => {
    stubGraphql({ RemoveGame: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    const { reload } = renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Root' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('owner sign-in required');
    expect(reload).not.toHaveBeenCalled();
  });
});
