import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import AdminItemControls from '../components/AdminItemControls';
import { AuthContext } from '../context/authContextValue';
import { WishlistContext } from '../context/wishlistContextValue';
import type { WishlistItem } from '../data/types';
import { DESC_MAX, GAME_MAX, GAME_MIN, MINS_MAX, PLAYERS_MAX } from '../data/suggestionLimits';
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

/** The list's heading, where focus goes when a card leaves it. */
function renderHeading(name: string) {
  render(
    <section id="collection">
      <h2 tabIndex={-1} data-focus-target="title">
        {name}
      </h2>
    </section>,
  );
}

/** The last operation sent: its name and variables. */
const lastSent = (spy: ReturnType<typeof stubGraphql>) => {
  const op = operations(spy).at(-1);
  return { op: op?.operationName, variables: op?.variables };
};

describe('AdminItemControls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('moves the game to Coming Soon with the chosen group and due label (We bought it)', async () => {
    const spy = stubGraphql({ MoveGame: () => ({ moveGame: { id: 'sug-1', status: 'ARRIVING' } }) });
    renderHeading('Wishlist');
    const { reload } = renderControls({ type: 'heavy' });
    fireEvent.click(screen.getByRole('button', { name: 'We bought Root' }));
    const sheet = screen.getByRole('dialog', { name: 'We bought it: Root' });
    // Heavy strategy files under Strategy, which the owner confirms.
    expect(within(sheet).getByRole('radio', { name: 'Strategy' })).toBeChecked();
    fireEvent.change(within(sheet).getByLabelText('When is it due? (optional)'), { target: { value: ' December 2 ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Move to Coming Soon' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The card is about to go: focus moves to the list's heading, not to the page.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Wishlist' })).toHaveFocus());
    expect(lastSent(spy)).toEqual({
      op: 'MoveGame',
      variables: { id: 'sug-1', to: 'ARRIVING', group: 'strat', arriving: 'December 2' },
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('makes the owner choose a group for a game no section files, and shows a refusal in the dialog', async () => {
    const spy = stubGraphql({
      MoveGame: () =>
        gqlError('Root needs its box art before it can move: edit it on the wishlist first', 'CONFLICT', 409),
    });
    const { reload } = renderControls({ type: 'suggested' });
    fireEvent.click(screen.getByRole('button', { name: 'We bought Root' }));
    const sheet = screen.getByRole('dialog', { name: 'We bought it: Root' });
    expect(
      within(sheet)
        .getAllByRole('radio')
        .some((r) => (r as HTMLInputElement).checked),
    ).toBe(false);
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Social Deduction' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Move to Coming Soon' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Root needs its box art');
    expect(lastSent(spy).variables).toMatchObject({ group: 'social' });
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('spaces its buttons 12px apart on a phone, for a 44px tap each, and 6px from `sm` up', () => {
    renderControls();
    const row = screen.getByRole('button', { name: `We bought ${item.name}` }).parentElement!;
    expect(row).toHaveClass('gap-3', 'sm:gap-1.5');
    for (const name of [`We bought ${item.name}`, `Edit ${item.name}`, `Remove ${item.name}`]) {
      expect(screen.getByRole('button', { name })).not.toHaveClass('sm:size-7');
    }
  });

  it('draws its buttons 28px and 4px apart from `sm` up in a footer too narrow for them, and never on a phone', () => {
    renderControls({}, true, true);
    const row = screen.getByRole('button', { name: `We bought ${item.name}` }).parentElement!;
    expect(row).toHaveClass('gap-3', 'sm:gap-1');
    expect(row).not.toHaveClass('sm:gap-1.5');
    for (const name of [`We bought ${item.name}`, `Edit ${item.name}`, `Remove ${item.name}`]) {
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
  });

  it('opens an edit form prefilled from the entry and saves the changes', async () => {
    const spy = stubGraphql({ EditGame: () => ({ editGame: { id: 'sug-1' } }) });
    const { reload } = renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const form = screen.getByRole('form', { name: 'Edit Root' });
    expect(within(form).getByLabelText('Name')).toHaveValue('Root');
    expect(within(form).getByLabelText('Section')).toHaveValue('');
    expect(within(form).getByLabelText('Minimum players')).toHaveValue(2);
    expect(within(form).getByLabelText('Maximum players')).toHaveValue(4);
    expect(within(form).getByLabelText('Minutes')).toHaveValue(90);
    expect(within(form).getByLabelText('Description')).toHaveValue('Woodland war.');
    expect(within(form).getByRole('button', { name: /Keywords/ })).toHaveTextContent('Strategy');

    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Root: Riverfolk' } });
    fireEvent.change(within(form).getByLabelText('Section'), { target: { value: 'heavy' } });
    fireEvent.change(within(form).getByLabelText('Minutes'), { target: { value: '60' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: ' Asymmetric. ' } });
    fireEvent.click(within(form).getByRole('button', { name: /Keywords/ }));
    const sheet = screen.getByRole('dialog', { name: 'Keywords' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Thematic' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Strategy' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(lastSent(spy)).toEqual({
      op: 'EditGame',
      variables: {
        id: 'sug-1',
        game: 'Root: Riverfolk',
        details: { min: 2, max: 4, mins: 60, desc: 'Asymmetric.', kw: ['thematic'], type: 'heavy' },
      },
    });
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Root' })).toBeInTheDocument();
  });

  it('bounds each field of the edit form as the API does', () => {
    renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const form = screen.getByRole('form', { name: 'Edit Root' });
    expect(within(form).getByLabelText('Name')).toHaveAttribute('minlength', String(GAME_MIN));
    expect(within(form).getByLabelText('Name')).toHaveAttribute('maxlength', String(GAME_MAX));
    expect(within(form).getByLabelText('Minimum players')).toHaveAttribute('max', String(PLAYERS_MAX));
    expect(within(form).getByLabelText('Maximum players')).toHaveAttribute('max', String(PLAYERS_MAX));
    expect(within(form).getByLabelText('Minutes')).toHaveAttribute('max', String(MINS_MAX));
    expect(within(form).getByLabelText('Description')).toHaveAttribute('maxlength', String(DESC_MAX));
  });

  it('keeps the form open and shows the reason when saving fails, and cancels cleanly', async () => {
    stubGraphql({ EditGame: () => gqlError('unknown wishlist type') });
    const { reload } = renderControls({ type: 'party', source: 'owner', suggestedBy: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    const form = screen.getByRole('form', { name: 'Edit Root' });
    expect(within(form).getByLabelText('Section')).toHaveValue('party');
    fireEvent.submit(form);
    expect(await screen.findByRole('alert')).toHaveTextContent('unknown wishlist type');
    expect(screen.getByRole('form', { name: 'Edit Root' })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Discarded' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    // Cancel discards: reopening starts from the entry again.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Root');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe("changing the game's BoardGameGeek match", () => {
    const entry = (bggId: number, year: number, over: object = {}) => ({
      bggId,
      name: 'Root',
      year,
      min: 3,
      max: 5,
      mins: 75,
      desc: `From ${year}.`,
      kw: [],
      img: null,
      weight: null,
      section: 'strategy',
      summary: `Root, ${year}.`,
      honours: [],
      ...over,
    });
    const two = { outcome: 'AMBIGUOUS', details: null, matches: [entry(1, 2007), entry(2, 2026)] };
    const open = () => {
      const view = renderControls({ bgg: 1, year: 2007 });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Root' }));
      return { ...view, form: screen.getByRole('form', { name: 'Edit Root' }) };
    };

    it('saves the cover picked and framed for its box art with the rest of the edit, and keeps the art without one', async () => {
      const covers = [
        { imageId: 5, thumbnail: 'https://cf.geekdo-images.com/t/pic5.jpg', name: 'Root', year: 2018, main: true },
        {
          imageId: 6,
          thumbnail: 'https://cf.geekdo-images.com/t/pic6.jpg',
          name: 'Root, reprint',
          year: 2020,
          main: false,
        },
      ];
      const spy = stubGraphql({
        BoxArtCovers: () => ({ boxArtCovers: { outcome: 'found', covers } }),
        EditGame: () => ({ editGame: { id: 'sug-1' } }),
      });
      const { form } = open();
      expect(screen.queryByRole('dialog', { name: 'Box art' })).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Change box art for Root' }));
      expect(await screen.findByRole('radiogroup', { name: 'Box art for Root' })).toBeInTheDocument();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      fireEvent.click(await screen.findByRole('radio', { name: 'Root, reprint (2020)' }));
      const preview = (await screen.findByRole('slider')).querySelector('img')!;
      Object.defineProperty(preview, 'naturalWidth', { value: 900 });
      Object.defineProperty(preview, 'naturalHeight', { value: 600 });
      fireEvent.load(preview);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(lastSent(spy).op).toBe('EditGame'));
      expect(operations(spy).find((o) => o.operationName === 'BoxArtCovers')?.variables).toEqual({ bggId: 1 });
      expect(lastSent(spy).variables).toMatchObject({ details: { art: { imageId: 6, zoom: 0.4, x: 0.5, y: 0.5 } } });
    });

    it("shows the game's current match as a card, and says so when it has none", () => {
      const { form } = open();
      expect(within(form).getByText('Root')).toBeInTheDocument();
      expect(within(form).getByText(/· 2007$/)).toBeInTheDocument();
      expect(within(form).getByRole('button', { name: 'Change match' })).toBeInTheDocument();
      renderControls({ bgg: undefined });
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit Root' })[1]);
      expect(screen.getByText('Not matched to a BoardGameGeek game yet.')).toBeInTheDocument();
    });

    it('lists every game with the name, newest first, and fills the form from the one picked', async () => {
      const spy = stubGraphql({
        PreviewGame: () => ({ previewGame: two }),
        EditGame: () => ({ editGame: { id: 'sug-1' } }),
      });
      const { reload, form } = open();
      fireEvent.click(within(form).getByRole('button', { name: 'Change match' }));
      const sheet = await screen.findByRole('dialog', { name: 'Which Root?' });
      expect(within(sheet).getByText('BoardGameGeek has 2 games called Root.')).toBeInTheDocument();
      const uses = within(sheet).getAllByRole('button', { name: /^Use / });
      expect(uses.map((b) => b.getAttribute('aria-label'))).toEqual([
        'Use Root (2026), BGG 2',
        'Use Root (2007), BGG 1',
      ]);
      expect(within(sheet).getByText('BGG 1 · current')).toBeInTheDocument();
      fireEvent.click(uses[0]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(within(form).getByLabelText('Minimum players')).toHaveValue(3);
      expect(within(form).getByLabelText('Maximum players')).toHaveValue(5);
      expect(within(form).getByLabelText('Minutes')).toHaveValue(75);
      expect(within(form).getByLabelText('Description')).toHaveValue('From 2026.');
      expect(within(form).getByText(/· 2026$/)).toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(lastSent(spy).variables).toMatchObject({ details: { mins: 75, bgg: '2' } });
    });

    it('leaves the id out of a save that keeps the current match, and closes the sheet with Escape', async () => {
      const spy = stubGraphql({
        PreviewGame: () => ({ previewGame: two }),
        EditGame: () => ({ editGame: { id: 'sug-1' } }),
      });
      const { form } = open();
      fireEvent.click(within(form).getByRole('button', { name: 'Change match' }));
      await screen.findByRole('dialog');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.submit(form);
      await waitFor(() => expect(lastSent(spy).op).toBe('EditGame'));
      expect((lastSent(spy).variables?.details as { bgg?: string }).bgg).toBeUndefined();
    });

    it('keeps focus on Change match while the lookup runs, so the sheet can hand it back', async () => {
      let finish: (answer: unknown) => void = () => undefined;
      stubGraphql({ PreviewGame: () => new Promise((resolve) => (finish = resolve)) });
      const { form } = open();
      const change = within(form).getByRole('button', { name: 'Change match' });
      change.focus();
      fireEvent.click(change);
      const looking = await within(form).findByRole('button', { name: 'Looking up…' });
      expect(looking).toBe(change);
      expect(looking).toHaveAttribute('aria-disabled', 'true');
      expect(looking).toHaveFocus();
      fireEvent.click(looking);
      finish({ previewGame: two });
      const sheet = await screen.findByRole('dialog');
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(change).toHaveFocus();
      expect(change).not.toHaveAttribute('aria-disabled');
    });

    it('hands focus back to Change match when the sheet closes, and keeps it on a card button through a re-render', async () => {
      stubGraphql({
        PreviewGame: () => ({ previewGame: two }),
        BoxArtCovers: () => ({ boxArtCovers: { outcome: 'none', covers: [] } }),
      });
      const { form } = open();
      // The box art picker's lookup finishes before the focus moves, not in the middle of it.
      await waitFor(() => expect(within(form).queryByText('Looking up the covers…')).not.toBeInTheDocument());
      const change = within(form).getByRole('button', { name: 'Change match' });
      change.focus();
      fireEvent.click(change);
      const sheet = await screen.findByRole('dialog');
      expect(sheet).toHaveFocus();
      const use = within(sheet).getAllByRole('button', { name: /^Use / })[0];
      use.focus();
      // Typing in the form re-renders the parent, and its inline onClose with it.
      fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Root 2' } });
      expect(use).toHaveFocus();
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(change).toHaveFocus();
    });

    it('has the sheet hold focus the moment it appears, so a card focused straight away keeps it', async () => {
      stubGraphql({ PreviewGame: () => ({ previewGame: two }) });
      const { form } = open();
      const change = within(form).getByRole('button', { name: 'Change match' });
      change.focus();
      // A MutationObserver runs as soon as the sheet is in the DOM, before
      // anything React leaves for a later task: as early as a person can act.
      let focusedOnArrival: Element | null = null;
      let use: HTMLElement | undefined;
      const seen = new MutationObserver(() => {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog || use) return;
        focusedOnArrival = document.activeElement;
        use = within(dialog as HTMLElement).getAllByRole('button', { name: /^Use / })[0];
        use.focus();
      });
      seen.observe(document.body, { childList: true, subtree: true });
      let sheet: HTMLElement;
      try {
        fireEvent.click(change);
        sheet = await screen.findByRole('dialog');
      } finally {
        seen.disconnect();
      }
      expect(focusedOnArrival).toBe(sheet);
      fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Root 2' } });
      expect(use).toHaveFocus();
      fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(change).toHaveFocus();
    });

    it('says why when BoardGameGeek has no game with the name', async () => {
      stubGraphql({ PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: null } }) });
      const { form } = open();
      fireEvent.click(within(form).getByRole('button', { name: 'Change match' }));
      expect(await within(form).findByRole('alert')).toHaveTextContent('BoardGameGeek had no match for “Root”.');
    });

    it('takes a pasted link or id, shows its game, and says why when it cannot', async () => {
      const spy = stubGraphql({
        PreviewBggId: ({ id }) =>
          String(id).trim() === '2'
            ? { previewBggId: { outcome: 'FOUND', details: entry(2, 2026), matches: null } }
            : gqlError('paste a BoardGameGeek game link (boardgamegeek.com/boardgame/…) or its id'),
        // The box art picker's lookup, for the entry the form shows: nothing to pick from here.
        BoxArtCovers: () => ({ boxArtCovers: { outcome: 'none', covers: [] } }),
        EditGame: () => ({ editGame: { id: 'sug-1' } }),
      });
      const { form } = open();
      expect(within(form).queryByLabelText('BoardGameGeek link or id')).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Paste a BGG link or id' }));
      const field = within(form).getByLabelText('BoardGameGeek link or id');
      expect(within(form).getByRole('button', { name: 'Look up' })).toBeDisabled();
      fireEvent.change(field, { target: { value: 'nonsense' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      expect(await within(form).findByRole('alert')).toHaveTextContent('paste a BoardGameGeek game link');
      fireEvent.change(field, { target: { value: ' 2 ' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      expect(await within(form).findByText(/· 2026$/)).toBeInTheDocument();
      expect(within(form).queryByRole('alert')).not.toBeInTheDocument();
      expect(within(form).getByLabelText('Description')).toHaveValue('From 2026.');
      expect(
        operations(spy)
          .filter((o) => o.operationName === 'PreviewBggId')
          .map((o) => o.variables),
      ).toEqual([{ id: 'nonsense' }, { id: ' 2 ' }]);
    });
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
