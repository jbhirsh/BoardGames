import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import AdminPanel from '../components/AdminPanel';
import { AuthContext } from '../context/authContextValue';
import { WishlistContext } from '../context/wishlistContextValue';
import { WISHLIST } from './helpers/wishlist';
import { GAME_MAX, GAME_MIN, NAME_MAX, NOTE_MAX } from '../data/suggestionLimits';
import type { WishlistItem } from '../data/types';
import { gqlError, operations, stubGraphql, type Reply } from './helpers/graphqlFetch';
import { getDisplayName } from '../client/displayName';

const PENDING = [
  { id: 'sug-1', game: 'Root', name: 'Alex', note: 'Mean fun' },
  { id: 'sug-2', game: 'Ark Nova', name: 'Sam', note: '' },
];

const FARAWAY = {
  bggId: 385761,
  name: 'Faraway',
  year: 2023,
  min: 2,
  max: 6,
  mins: 30,
  desc: 'Explore Alula backwards.',
  kw: ['card-game', 'quick-play'],
  img: 'https://cf.geekdo-images.com/faraway.jpg',
  weight: null,
  section: 'heavy',
  summary: null,
  honours: [],
};

/** What an entry keeps of FARAWAY's preview: everything but BGG's name for it. */
const FARAWAY_STORED = {
  bggId: 385761,
  year: 2023,
  min: 2,
  max: 6,
  mins: 30,
  desc: 'Explore Alula backwards.',
  kw: ['card-game', 'quick-play'],
  img: FARAWAY.img,
  section: 'heavy',
};

/** A preview as the API answers one: its outcome, and what BoardGameGeek has when it found the game. */
interface PreviewBody {
  outcome: string;
  details?: object;
  matches?: object[];
}
type PreviewAnswer =
  PreviewBody | Reply | ((game: string, signal?: AbortSignal) => PreviewBody | Reply | Promise<PreviewBody | Reply>);

/** The API: the queue (or a lost network), what every mutation answers, and how previews go. */
function mockApi(
  pending: unknown[] | Error = PENDING,
  mutation: { lookup?: string } | Reply = {},
  preview: PreviewAnswer = { outcome: 'FOUND', details: FARAWAY },
  covers: object[] = [],
) {
  const lookup = 'lookup' in mutation ? mutation.lookup : null;
  const answer = (field: string) => () => ('status' in mutation ? mutation : { [field]: { lookup } });
  const asPreview = (body: PreviewBody | Reply) =>
    'status' in body
      ? body
      : { previewGame: { outcome: body.outcome, details: body.details ?? null, matches: body.matches ?? null } };
  return stubGraphql({
    PendingSuggestions: () => {
      if (pending instanceof Error) throw pending;
      return { pendingSuggestions: pending };
    },
    PreviewGame: async ({ game }, init) =>
      asPreview(typeof preview === 'function' ? await preview(String(game), init?.signal ?? undefined) : preview),
    // The box art picker's lookup: nothing to pick from here (BoxArtPicker.test.tsx has its own).
    BoxArtCovers: () => ({ boxArtCovers: { outcome: covers.length > 0 ? 'found' : 'none', covers } }),
    DecideSuggestion: answer('decideSuggestion'),
    AddGame: answer('addGame'),
  });
}

function renderPanel(items: WishlistItem[] = WISHLIST) {
  const reload = vi.fn();
  const auth = { admin: true, loaded: true, refresh: vi.fn(async () => {}) };
  render(
    <AuthContext.Provider value={auth}>
      <WishlistContext.Provider value={{ items, loaded: true, failed: false, reload }}>
        <AdminPanel />
      </WishlistContext.Provider>
    </AuthContext.Provider>,
  );
  return reload;
}

/** What was sent besides the queue and the box art picker's lookups: each operation's name and its variables. */
const sent = (spy: ReturnType<typeof mockApi>) =>
  operations(spy)
    .filter((o) => o.operationName !== 'PendingSuggestions' && o.operationName !== 'BoxArtCovers')
    .map((o) => ({ op: o.operationName, ...o.variables }));
// The queue looks each suggestion up as it loads, so its decisions are picked out of what was sent.
const decisions = (spy: ReturnType<typeof mockApi>) => sent(spy).filter((b) => b.op === 'DecideSuggestion');
const nameBox = (suggester: string, game: string) =>
  screen.getByRole('textbox', { name: `Game name for ${suggester}'s suggestion “${game}”` });
const lookUpButton = (suggester: string, game: string) =>
  screen.getByRole('button', { name: `Look up the name for ${suggester}'s suggestion “${game}”` });

/** Two English editions of Faraway, for the box art picker. */
const COVERS = [
  { imageId: 11, thumbnail: 'https://cf.geekdo-images.com/t/pic11.jpg', name: 'Faraway', year: 2023, main: true },
  {
    imageId: 12,
    thumbnail: 'https://cf.geekdo-images.com/t/pic12.jpg',
    name: 'Faraway, second printing',
    year: 2024,
    main: false,
  },
];

/** Picks a cover in `scope` and says its picture has loaded, a tall one, as the browser does. */
async function pickCover(container: HTMLElement, name: string) {
  fireEvent.click(await within(container).findByRole('button', { name: /^Change box art for/ }));
  const scope = screen;
  fireEvent.click(await scope.findByRole('radio', { name }));
  const preview = (await scope.findByRole('slider')).querySelector('img')!;
  Object.defineProperty(preview, 'naturalWidth', { value: 600 });
  Object.defineProperty(preview, 'naturalHeight', { value: 900 });
  fireEvent.load(preview);
}

describe('AdminPanel', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('lists the queue with each suggester and note', async () => {
    mockApi();
    renderPanel();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Root')).toBe(nameBox('Alex', 'Root'));
    expect(screen.getByText(/from Alex: “Mean fun”/)).toBeInTheDocument();
    expect(screen.getByText(/from Sam$/)).toBeInTheDocument();
  });

  it('approves as JSON, drops the row and reloads the wishlist', async () => {
    const spy = mockApi();
    const reload = renderPanel();
    await waitFor(() => expect(screen.getAllByText('Explore Alula backwards.')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
    await waitFor(() => expect(screen.queryByDisplayValue('Root')).not.toBeInTheDocument());
    expect(decisions(spy)).toEqual([
      { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1', details: FARAWAY_STORED },
    ]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue('Ark Nova')).toBeInTheDocument();
  });

  it('approves as the friend wrote it when the lookup has not come back, and reloads the wishlist', async () => {
    const spy = mockApi(PENDING, {}, () => new Promise(() => {}));
    const reload = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Root' }));
    await waitFor(() => expect(screen.queryByDisplayValue('Root')).not.toBeInTheDocument());
    expect(decisions(spy)).toEqual([{ op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1' }]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('denies without reloading, and says when the queue is empty', async () => {
    const spy = mockApi([PENDING[0]]);
    const reload = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Deny Root' }));
    expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
    expect(decisions(spy)).toEqual([{ op: 'DecideSuggestion', decision: 'DENY', id: 'sug-1' }]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reports a failed decision and a failed queue load', async () => {
    mockApi(PENDING, gqlError('Root was already denied'));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Root' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Root was already denied');
    expect(screen.getByDisplayValue('Root')).toBeInTheDocument();
    vi.restoreAllMocks();

    mockApi(new Error('offline'));
    renderPanel();
    expect(await screen.findByText(/Couldn't load the queue/)).toBeInTheDocument();
  });

  it('bounds each field of the add form as the API does', async () => {
    mockApi([]);
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    expect(within(form).getByLabelText('Game')).toHaveAttribute('minlength', String(GAME_MIN));
    expect(within(form).getByLabelText('Game')).toHaveAttribute('maxlength', String(GAME_MAX));
    expect(within(form).getByLabelText('Added by')).toHaveAttribute('maxlength', String(NAME_MAX));
    expect(within(form).getByLabelText(/Note/)).toHaveAttribute('maxlength', String(NOTE_MAX));
  });

  it('adds a game with the cover the owner picked and framed, and with none when none was picked', async () => {
    const spy = mockApi([], {}, { outcome: 'FOUND', details: FARAWAY }, COVERS);
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    await pickCover(form, 'Faraway, second printing (2024)');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Add to wishlist' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Faraway is on the wishlist.'));
    const add = sent(spy).find((b) => b.op === 'AddGame');
    // Zooming in keeps what is at the middle of the square there, so the cover's y moves with it.
    expect(add).toMatchObject({ art: { imageId: 12, zoom: 0.6, x: 0.5, y: 0.275 } });
  });

  it('adds a game with no art field when no cover was picked', async () => {
    const spy = mockApi([], {}, { outcome: 'FOUND', details: FARAWAY }, COVERS);
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    await within(form).findByRole('button', { name: 'Change box art for Faraway' });
    fireEvent.click(within(form).getByRole('button', { name: 'Add to wishlist' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Faraway is on the wishlist.'));
    expect(sent(spy).find((b) => b.op === 'AddGame')).not.toHaveProperty('art');
  });

  it('looks a game up first, shows what BoardGameGeek has, then adds it with those details', async () => {
    localStorage.setItem('gameroom:name', 'Jess H');
    const spy = mockApi([]);
    const reload = renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    expect(within(form).getByLabelText('Added by')).toHaveValue('Jess H');
    // A game the wishlist doesn't already carry; the form refuses those.
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: ' Faraway ' } });
    fireEvent.change(within(form).getByLabelText(/Note/), { target: { value: 'Card drafting' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));

    expect(await within(form).findByText('Explore Alula backwards.')).toBeInTheDocument();
    expect(within(form).getByText('(2023)')).toBeInTheDocument();
    expect(within(form).getByText('2–6 players · 30 min')).toBeInTheDocument();
    expect(
      within(within(form).getByRole('list', { name: 'Keywords' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cards', 'Quick']);
    expect(within(form).getByRole('presentation')).toHaveAttribute('src', FARAWAY.img);
    expect(within(form).queryByLabelText('Section')).not.toBeInTheDocument();
    expect(within(form).queryByText(/^Goes under/)).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    fireEvent.click(within(form).getByRole('button', { name: 'Add to wishlist' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Faraway is on the wishlist.'));
    const stored = {
      bggId: 385761,
      year: 2023,
      min: 2,
      max: 6,
      mins: 30,
      desc: 'Explore Alula backwards.',
      kw: ['card-game', 'quick-play'],
      img: FARAWAY.img,
      section: 'heavy',
    };
    expect(sent(spy)).toEqual([
      { op: 'PreviewGame', game: 'Faraway' },
      { op: 'AddGame', game: 'Faraway', name: 'Jess H', note: 'Card drafting', details: stored },
    ]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(within(form).getByLabelText('Game')).toHaveValue('');
    expect(within(form).queryByText('Explore Alula backwards.')).not.toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Look up' })).toBeInTheDocument();
  });

  describe('when BoardGameGeek has several games with the name', () => {
    const edition = (bggId: number, year: number) => ({ ...FARAWAY, bggId, year, desc: `Edition of ${year}.` });
    const several: PreviewBody = { outcome: 'AMBIGUOUS', matches: [edition(1, 2007), edition(2, 2026)] };

    it('asks which on the add form, and adds the one picked, never a guess', async () => {
      const spy = mockApi([], {}, several);
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      expect(await within(form).findByText(/has several games called “Faraway”/)).toBeInTheDocument();
      expect(within(form).queryByRole('button', { name: 'Add anyway' })).not.toBeInTheDocument();
      expect(within(form).queryByRole('button', { name: 'Look up again' })).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Choose which one' }));
      const sheet = await screen.findByRole('dialog', { name: 'Which Faraway?' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Use Faraway (2007), BGG 1' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(within(form).getByText('Edition of 2007.')).toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Add to wishlist' }));
      await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Faraway is on the wishlist.'));
      expect(sent(spy).at(-1)).toMatchObject({ op: 'AddGame', details: { bggId: 1, year: 2007 } });
    });

    it('opens the choice instead of approving a queued suggestion, and approves the one picked', async () => {
      const spy = mockApi([PENDING[0]], {}, several);
      renderPanel();
      expect(await screen.findByText(/has several games called “Root”/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      const sheet = await screen.findByRole('dialog', { name: 'Which Root?' });
      expect(decisions(spy)).toEqual([]);
      fireEvent.click(within(sheet).getByRole('button', { name: 'Use Faraway (2026), BGG 2' }));
      expect(await screen.findByText('Edition of 2026.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toMatchObject([
        { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1', details: { bggId: 2, year: 2026 } },
      ]);
    });
  });

  it('refuses a bad name before posting', async () => {
    const spy = mockApi([]);
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
    fireEvent.change(within(form).getByLabelText('Added by'), { target: { value: '!!' } });
    fireEvent.submit(form);
    expect(within(form).getByRole('status')).toHaveTextContent('Use 1–30 letters');
    expect(sent(spy)).toEqual([]);

    fireEvent.change(within(form).getByLabelText('Added by'), { target: { value: 'Jess' } });
    fireEvent.submit(form);
    await within(form).findByRole('button', { name: 'Add to wishlist' });
    fireEvent.submit(form);
    await waitFor(() => expect(sent(spy)).toHaveLength(2));
    expect(sent(spy)[1]).toMatchObject({ op: 'AddGame', game: 'Faraway', name: 'Jess', note: '' });
    expect(sent(spy)[1]).not.toHaveProperty('type');
  });

  it('says on the form why BoardGameGeek found nothing, and can add the game anyway without details', async () => {
    const spy = mockApi([], {}, { outcome: 'NO_MATCH' });
    const reload = renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Magical Athlete' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    const notice = await within(form).findByText(/^BoardGameGeek had no match for “Magical Athlete”\. Check the name/);
    expect(notice.closest('.notice')).toHaveClass('notice-warning');
    // The lookup's area is the live region, so the notice carries no role of its own.
    expect(notice.closest('.notice')).not.toHaveAttribute('role');
    expect(reload).not.toHaveBeenCalled();

    fireEvent.click(within(form).getByRole('button', { name: 'Add anyway' }));
    await waitFor(() =>
      expect(within(form).getByRole('status')).toHaveTextContent('Magical Athlete is on the wishlist.'),
    );
    expect(sent(spy)[1]).toEqual({
      op: 'AddGame',
      game: 'Magical Athlete',
      name: 'Jess',
      note: '',
      details: null,
    });
    expect(within(form).queryByText(/had no match/)).not.toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('looks up again on request, and sets an answer aside once the name changes', async () => {
    const spy = mockApi([], {}, { outcome: 'UNAVAILABLE' });
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Magical Athlete' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    expect(await within(form).findByText(/^BoardGameGeek didn't answer for “Magical Athlete”/)).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Look up again' }));
    await waitFor(() =>
      expect(sent(spy)).toEqual([
        { op: 'PreviewGame', game: 'Magical Athlete' },
        { op: 'PreviewGame', game: 'Magical Athlete' },
      ]),
    );
    await within(form).findByRole('button', { name: 'Add anyway' });

    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Magical Athletes' } });
    expect(within(form).queryByText(/didn't answer/)).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: 'Look up again' })).not.toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Look up' })).toBeInTheDocument();
  });

  it('names a missing or refused token on the form', async () => {
    mockApi([], {}, { outcome: 'NO_TOKEN' });
    renderPanel();
    let form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Magical Athlete' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    expect(await within(form).findByText(/the BoardGameGeek token \(BGG_API_TOKEN\) is missing/)).toBeInTheDocument();
    vi.restoreAllMocks();
    cleanup();

    mockApi([], {}, { outcome: 'REFUSED' });
    renderPanel();
    form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Magical Athlete' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    expect(
      await within(form).findByText(/BoardGameGeek refused the request \(check BGG_API_TOKEN\)/),
    ).toBeInTheDocument();
  });

  it('shows the server reason when the lookup itself fails, and stores nothing', async () => {
    const spy = mockApi([], {}, gqlError('owner sign-in required'));
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('owner sign-in required'));
    expect(within(form).getByRole('button', { name: 'Look up' })).toBeEnabled();
    expect(sent(spy)).toEqual([{ op: 'PreviewGame', game: 'Faraway' }]);
  });

  it('says one player, and leaves out an unknown time', async () => {
    mockApi(
      [],
      {},
      {
        outcome: 'FOUND',
        details: { ...FARAWAY, min: 1, max: 1, mins: 0, year: undefined, img: undefined, kw: [], desc: '' },
      },
    );
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
    expect(await within(form).findByText('1 player')).toBeInTheDocument();
    expect(within(form).queryByRole('presentation')).not.toBeInTheDocument();
    expect(within(form).queryByRole('list', { name: 'Keywords' })).not.toBeInTheDocument();
  });

  it('shows the server reason when adding fails', async () => {
    mockApi([], gqlError('Root is already on the list'));
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Root' } });
    fireEvent.submit(form);
    await within(form).findByRole('button', { name: 'Add to wishlist' });
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Root is already on the list'));
  });

  it('refuses to add a game the wishlist already lists, before posting', async () => {
    const spy = mockApi([]);
    renderPanel();
    const form = await screen.findByRole('form', { name: 'Add a game' });
    fireEvent.change(within(form).getByLabelText('Game'), { target: { value: WISHLIST[0].name.toUpperCase() } });
    fireEvent.submit(form);
    expect(within(form).getByRole('status')).toHaveTextContent(`${WISHLIST[0].name} is already on the wishlist.`);
    expect(sent(spy)).toEqual([]);
  });

  it('says nothing about duplicates when there are none', async () => {
    mockApi([]);
    renderPanel();
    expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
    expect(screen.queryByText('Already on the wishlist')).not.toBeInTheDocument();
  });

  it('says when an approved suggestion got no details, and clears it on the next decision', async () => {
    mockApi(PENDING, { lookup: 'UNAVAILABLE' });
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Root' }));
    const notice = await screen.findByText(/^Approved, but BoardGameGeek didn't answer for “Root”/);
    // Only the decision's outcome sits in a live region, not the whole queue
    // (whose rows' previews would be read out); it announces the notice, so
    // the notice itself carries no role.
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull();
    expect(notice.closest('.admin-queue')).not.toHaveAttribute('aria-live');
    expect(notice.closest('.notice')).not.toHaveAttribute('role');
    fireEvent.click(screen.getByRole('button', { name: 'Deny Ark Nova' }));
    await waitFor(() => expect(screen.queryByText(/^Approved, but/)).not.toBeInTheDocument());
  });

  describe("the queue's previews", () => {
    const ROOT_FOUND = { ...FARAWAY, bggId: 237182, name: 'Root', year: 2018, desc: 'Woodland war.', kw: ['strategy'] };
    const ROOT_STORED = { ...FARAWAY_STORED, bggId: 237182, year: 2018, desc: 'Woodland war.', kw: ['strategy'] };
    const byGame = (answers: Record<string, unknown>) => (game: string) =>
      (answers[game] ?? { outcome: 'NO_MATCH' }) as PreviewBody;

    /** A preview that answers only when the test says, keeping the signal it was sent with. */
    function heldPreviews() {
      const held: Array<{ game: string; signal?: AbortSignal; answer: (body: PreviewBody) => void }> = [];
      const preview = (game: string, signal?: AbortSignal) =>
        new Promise<PreviewBody>((resolve) => {
          held.push({ game, signal, answer: resolve });
        });
      return { held, preview };
    }

    it('looks the pending games up one at a time in row order, showing each as it comes back, without announcing them', async () => {
      const { held, preview } = heldPreviews();
      const spy = mockApi(PENDING, {}, preview);
      renderPanel();
      await waitFor(() => expect(held.map((h) => h.game)).toEqual(['Root']));
      expect(screen.getByText('Looking up “Root” on BoardGameGeek…')).toBeInTheDocument();
      expect(screen.getByText('Looking up “Ark Nova” on BoardGameGeek…')).toBeInTheDocument();

      held[0].answer({ outcome: 'FOUND', details: ROOT_FOUND });
      expect(await screen.findByText('Woodland war.')).toBeInTheDocument();
      expect(screen.getByText('(2018)')).toBeInTheDocument();
      expect(screen.getByText('2–6 players · 30 min')).toBeInTheDocument();
      await waitFor(() => expect(held.map((h) => h.game)).toEqual(['Root', 'Ark Nova']));
      expect(sent(spy)).toEqual([
        { op: 'PreviewGame', game: 'Root' },
        { op: 'PreviewGame', game: 'Ark Nova' },
      ]);

      held[1].answer({ outcome: 'NO_MATCH' });
      const notice = await screen.findByText(
        /^BoardGameGeek had no match for “Ark Nova”\. Check the name and look it up again, or approve it and fill in its details with Edit\.$/,
      );
      expect(notice.closest('.notice')).toHaveClass('notice-warning');
      // Every row's preview arrives on load, so none is announced: no live
      // region around it, and no role on the notice.
      expect(notice.closest('[aria-live]')).toBeNull();
      expect(notice.closest('.notice')).not.toHaveAttribute('role');
      expect(screen.queryByText(/^Looking up/)).not.toBeInTheDocument();
    });

    it('lets a row look its name up while it still waits its turn', async () => {
      const { held, preview } = heldPreviews();
      mockApi(PENDING, {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      fireEvent.click(lookUpButton('Sam', 'Ark Nova'));
      await waitFor(() => expect(held.map((h) => h.game)).toEqual(['Root', 'Ark Nova']));
      held[1].answer({ outcome: 'FOUND', details: FARAWAY });
      expect(await screen.findByText('Explore Alula backwards.')).toBeInTheDocument();
      // Its turn in the line was given up, so Root's answer sends nothing more.
      held[0].answer({ outcome: 'NO_MATCH' });
      await screen.findByText(/had no match for “Root”/);
      expect(held).toHaveLength(2);
    });

    it('approves with what the preview found, or with no details when it found nothing', async () => {
      const spy = mockApi(PENDING, {}, byGame({ Root: { outcome: 'FOUND', details: ROOT_FOUND } }));
      renderPanel();
      await screen.findByText('Woodland war.');
      await screen.findByText(/had no match for “Ark Nova”/);
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      await waitFor(() => expect(screen.queryByDisplayValue('Root')).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'Approve Ark Nova' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([
        { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1', details: ROOT_STORED },
        { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-2', details: null },
      ]);
    });

    it("leaves the lookup to the server at approval when BoardGameGeek didn't answer the preview", async () => {
      const spy = mockApi([PENDING[0]], {}, { outcome: 'UNAVAILABLE' });
      renderPanel();
      await screen.findByText(/BoardGameGeek didn't answer for “Root”/);
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([{ op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1' }]);
    });

    it('can approve while the preview is still loading, leaving the lookup to the server', async () => {
      const { held, preview } = heldPreviews();
      const spy = mockApi([PENDING[0]], {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      expect(screen.getByRole('button', { name: 'Approve Root' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([{ op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1' }]);
    });

    it('says why the preview itself failed, and then leaves the lookup to the server', async () => {
      const spy = mockApi([PENDING[0]], {}, gqlError('owner sign-in required'));
      renderPanel();
      expect(await screen.findByText('owner sign-in required')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([{ op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1' }]);
    });

    it('aborts the preview still out when the queue goes away, and sends none of those waiting', async () => {
      const { held, preview } = heldPreviews();
      mockApi(PENDING, {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      expect(held[0].signal?.aborted).toBe(false);
      cleanup();
      expect(held[0].signal?.aborted).toBe(true);
      held[0].answer({ outcome: 'NO_MATCH' });
      await new Promise((r) => setTimeout(r, 0));
      expect(held).toHaveLength(1);
    });

    it('approves with the cover the owner picked for it, and without one otherwise', async () => {
      const spy = mockApi([PENDING[0]], {}, { outcome: 'FOUND', details: FARAWAY }, COVERS);
      renderPanel();
      const row = (await screen.findByText(/from Alex/)).closest('li')!;
      await pickCover(row, 'Faraway (2023), the main image');
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      const decide = sent(spy).find((b) => b.op === 'DecideSuggestion');
      expect(decide).toMatchObject({ art: { imageId: 11, zoom: 0.5, x: 0.5, y: 0.2 }, details: FARAWAY_STORED });
    });

    it('drops the cover it was picked for when the corrected name finds no game', async () => {
      const spy = mockApi(
        [PENDING[0]],
        {},
        byGame({ Root: { outcome: 'FOUND', details: FARAWAY }, Nowhere: { outcome: 'NO_MATCH' } }),
        COVERS,
      );
      renderPanel();
      const row = (await screen.findByText(/from Alex/)).closest('li')!;
      await pickCover(row, 'Faraway (2023), the main image');
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Nowhere' } });
      fireEvent.click(lookUpButton('Alex', 'Root'));
      expect(await screen.findByText(/had no match for “Nowhere”/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Nowhere' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      const decide = sent(spy).find((b) => b.op === 'DecideSuggestion')!;
      expect(decide).toMatchObject({ game: 'Nowhere' });
      expect(decide).not.toHaveProperty('art');
    });

    it('corrects a misspelt name: sets the old preview aside, looks the new one up, and approves it under that name', async () => {
      const MISSPELT = { id: 'sug-3', game: 'Arkham Horry', name: 'Robin', note: '' };
      const ARKHAM = {
        ...FARAWAY,
        bggId: 15987,
        name: 'Arkham Horror',
        year: 2005,
        desc: 'Investigate Arkham.',
        kw: ['cooperative'],
      };
      const spy = mockApi([MISSPELT], {}, byGame({ 'Arkham Horror': { outcome: 'FOUND', details: ARKHAM } }));
      const reload = renderPanel();
      await screen.findByText(/had no match for “Arkham Horry”/);

      fireEvent.change(nameBox('Robin', 'Arkham Horry'), { target: { value: ' Arkham Horror ' } });
      expect(screen.queryByText(/had no match/)).not.toBeInTheDocument();
      expect(
        screen.getByText('Look the corrected name up to check its details; Approve does that first.'),
      ).toBeInTheDocument();
      expect(screen.getByText(/from Robin as “Arkham Horry”/)).toBeInTheDocument();

      fireEvent.click(lookUpButton('Robin', 'Arkham Horry'));
      expect(await screen.findByText('Investigate Arkham.')).toBeInTheDocument();
      // Approve and Deny are named by the name as it now stands.
      expect(screen.queryByRole('button', { name: 'Approve Arkham Horry' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Deny Arkham Horror' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Arkham Horror' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(sent(spy)).toEqual([
        { op: 'PreviewGame', game: 'Arkham Horry' },
        { op: 'PreviewGame', game: 'Arkham Horror' },
        {
          op: 'DecideSuggestion',
          decision: 'APPROVE',
          id: 'sug-3',
          game: 'Arkham Horror',
          details: { ...FARAWAY_STORED, bggId: 15987, year: 2005, desc: 'Investigate Arkham.', kw: ['cooperative'] },
        },
      ]);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('looks a corrected name up before approving it, rather than approve with the old preview', async () => {
      const spy = mockApi(
        [PENDING[0]],
        {},
        byGame({ Root: { outcome: 'FOUND', details: ROOT_FOUND }, 'Root: Underworld': { outcome: 'NO_MATCH' } }),
      );
      renderPanel();
      await screen.findByText('Woodland war.');
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root: Underworld' } });
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root: Underworld' }));
      expect(await screen.findByText(/had no match for “Root: Underworld”/)).toBeInTheDocument();
      expect(decisions(spy)).toEqual([]);

      fireEvent.click(screen.getByRole('button', { name: 'Approve Root: Underworld' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([
        { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1', game: 'Root: Underworld', details: null },
      ]);
    });

    it('sends a corrected name whose lookup is still out without details, so the server looks it up', async () => {
      const { held, preview } = heldPreviews();
      const spy = mockApi([PENDING[0]], {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root: Marauder' } });
      fireEvent.submit(nameBox('Alex', 'Root').closest('form')!);
      await waitFor(() => expect(held).toHaveLength(2));
      // The friend's lookup is set aside once another is asked for.
      expect(held[0].signal?.aborted).toBe(true);
      expect(screen.getByText('Looking up “Root: Marauder” on BoardGameGeek…')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root: Marauder' }));
      expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
      expect(decisions(spy)).toEqual([
        { op: 'DecideSuggestion', decision: 'APPROVE', id: 'sug-1', game: 'Root: Marauder' },
      ]);
    });

    it('refuses a correction the wishlist already lists, before posting', async () => {
      const spy = mockApi([PENDING[0]]);
      renderPanel();
      await screen.findByText('Explore Alula backwards.');
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: WISHLIST[0].name.toLowerCase() } });
      fireEvent.click(screen.getByRole('button', { name: `Approve ${WISHLIST[0].name.toLowerCase()}` }));
      expect(screen.getByText(`${WISHLIST[0].name} is already on the wishlist.`)).toBeInTheDocument();
      expect(decisions(spy)).toEqual([]);
      expect(sent(spy)).toEqual([{ op: 'PreviewGame', game: 'Root' }]);
      // Editing the name again clears it.
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root: The Riverfolk' } });
      expect(screen.queryByText(/is already on the wishlist/)).not.toBeInTheDocument();
    });

    it('names the corrected game when its approval got no details', async () => {
      const { held, preview } = heldPreviews();
      mockApi([PENDING[0]], { lookup: 'NO_MATCH' }, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root: Marauder' } });
      fireEvent.submit(nameBox('Alex', 'Root').closest('form')!);
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root: Marauder' }));
      expect(
        await screen.findByText(/^Approved, but BoardGameGeek had no match for “Root: Marauder”/),
      ).toBeInTheDocument();
    });

    it("labels each row's name and buttons by the suggestion, so one friend's two stay apart, and bounds the name as the API does", async () => {
      mockApi([PENDING[1], { id: 'sug-4', game: 'Azul', name: 'Sam', note: '' }]);
      renderPanel();
      const box = await screen.findByRole('textbox', { name: "Game name for Sam's suggestion “Ark Nova”" });
      expect(box).toHaveValue('Ark Nova');
      expect(nameBox('Sam', 'Azul')).toHaveValue('Azul');
      expect(box).toHaveAttribute('minlength', String(GAME_MIN));
      expect(box).toHaveAttribute('maxlength', String(GAME_MAX));
      expect(screen.getByRole('button', { name: 'Deny Ark Nova' })).toHaveTextContent(/^Deny$/);
      expect(lookUpButton('Sam', 'Ark Nova')).toHaveTextContent(/^Look up$/);
      expect(lookUpButton('Sam', 'Azul')).toBeInTheDocument();
    });
  });
});

/** A promise the test settles by hand. */
function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('AdminPanel: what each state of the queue and the form shows', () => {
  const edition = (bggId: number, year: number) => ({ ...FARAWAY, bggId, year, desc: `Edition of ${year}.` });
  const several: PreviewBody = { outcome: 'AMBIGUOUS', matches: [edition(1, 2007), edition(2, 2026)] };
  const rowOf = (suggester: string, game: string) => nameBox(suggester, game).closest('li')!;
  const heldPreviews = () => {
    const held: Array<{ game: string; signal?: AbortSignal; answer: (body: PreviewBody) => void }> = [];
    const preview = (game: string, signal?: AbortSignal) =>
      new Promise<PreviewBody>((resolve) => {
        held.push({ game, signal, answer: resolve });
      });
    return { held, preview };
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('shows only what the queue is in: loading, the list or nothing, never the others', async () => {
    mockApi();
    renderPanel();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText('Nothing waiting.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load the queue/)).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await screen.findByDisplayValue('Root');
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.queryByText('Nothing waiting.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load the queue/)).not.toBeInTheDocument();
    // The queue's own rows: a row's lookup may list matches of its own as it answers.
    expect(screen.getAllByRole('list')[0].children).toHaveLength(2);
  });

  it('shows an empty queue as a line, with no list, and a failed one as its own line', async () => {
    mockApi([]);
    renderPanel();
    expect(await screen.findByText('Nothing waiting.')).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    cleanup();
    vi.restoreAllMocks();
    mockApi(new Error('offline'));
    renderPanel();
    expect(await screen.findByText(/Couldn't load the queue/)).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.queryByText('Nothing waiting.')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('asks for the queue with a signal, aborted when the panel goes', async () => {
    let signal: AbortSignal | undefined;
    stubGraphql({
      PendingSuggestions: (_vars, init) => {
        signal = init?.signal ?? undefined;
        return { pendingSuggestions: [] };
      },
    });
    renderPanel();
    await screen.findByText('Nothing waiting.');
    expect(signal).toBeDefined();
    expect(signal!.aborted).toBe(false);
    cleanup();
    expect(signal!.aborted).toBe(true);
  });

  it("keeps every row from deciding while one decision is out, and clears the last one's error when the next starts", async () => {
    const second = gate<unknown>();
    let calls = 0;
    stubGraphql({
      PendingSuggestions: () => ({ pendingSuggestions: PENDING }),
      PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details: FARAWAY, matches: null } }),
      DecideSuggestion: () => (++calls === 1 ? gqlError('Root was already denied') : second.promise),
    });
    renderPanel();
    await waitFor(() => expect(screen.getAllByText('Explore Alula backwards.')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Root was already denied');
    expect(screen.getByRole('button', { name: 'Approve Root' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Deny Ark Nova' }));
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    for (const name of ['Approve Root', 'Deny Root', 'Approve Ark Nova', 'Deny Ark Nova']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    second.resolve({ decideSuggestion: { lookup: null } });
    await waitFor(() => expect(screen.queryByDisplayValue('Ark Nova')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Approve Root' })).toBeEnabled();
  });

  describe('a name BoardGameGeek has several games for', () => {
    it("opens the choice on the row only when asked, closes it with Close, and doesn't reopen it for a later lookup", async () => {
      mockApi([PENDING[0]], {}, several);
      renderPanel();
      expect(await screen.findByText(/has several games called “Root”/)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Choose which one' }));
      let sheet = await screen.findByRole('dialog', { name: 'Which Root?' });
      fireEvent.click(within(sheet).getByRole('button', { name: /^Close Which/ }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Choose which one' }));
      sheet = await screen.findByRole('dialog', { name: 'Which Root?' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Use Faraway (2007), BGG 1' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByText('Edition of 2007.')).toBeInTheDocument();
      // Another name that is as ambiguous answers with its notice, not with the sheet already open.
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root again' } });
      fireEvent.click(lookUpButton('Alex', 'Root'));
      expect(await screen.findByText(/has several games called “Root again”/)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('offers the choice only for an answer that has one', async () => {
      mockApi([PENDING[0]], {}, { outcome: 'NO_MATCH' });
      renderPanel();
      expect(await screen.findByText(/had no match for “Root”/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Choose which one' })).not.toBeInTheDocument();
    });

    it('drops the choice when the name changes under it', async () => {
      mockApi([PENDING[0]], {}, several);
      renderPanel();
      await screen.findByText(/has several games called “Root”/);
      fireEvent.click(screen.getByRole('button', { name: 'Approve Root' }));
      await screen.findByRole('dialog', { name: 'Which Root?' });
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Roo' } });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it("opens the add form's choice only when asked, closes it with Close, and drops it when the name changes", async () => {
      mockApi([], {}, several);
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      expect(await within(form).findByText(/has several games called “Faraway”/)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(within(form).getByRole('button', { name: 'Choose which one' }));
      const sheet = await screen.findByRole('dialog', { name: 'Which Faraway?' });
      fireEvent.click(within(sheet).getByRole('button', { name: /^Close Which/ }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      fireEvent.click(within(form).getByRole('button', { name: 'Choose which one' }));
      await screen.findByRole('dialog', { name: 'Which Faraway?' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraways' } });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it("doesn't reopen the add form's choice for the next ambiguous lookup after one was picked", async () => {
      mockApi([], {}, several);
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      await within(form).findByText(/has several games called “Faraway”/);
      fireEvent.click(within(form).getByRole('button', { name: 'Choose which one' }));
      const sheet = await screen.findByRole('dialog', { name: 'Which Faraway?' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Use Faraway (2007), BGG 1' }));
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway 2' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      await within(form).findByText(/has several games called “Faraway 2”/);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe("a queued row's lookup", () => {
    it('drops an error when the name is looked up again', async () => {
      let calls = 0;
      mockApi([PENDING[0]], {}, () => (++calls === 1 ? gqlError('owner sign-in required') : new Promise(() => {})));
      renderPanel();
      expect(await screen.findByText('owner sign-in required')).toBeInTheDocument();
      fireEvent.click(lookUpButton('Alex', 'Root'));
      await screen.findByText('Looking up “Root” on BoardGameGeek…');
      expect(screen.queryByText('owner sign-in required')).not.toBeInTheDocument();
    });

    it('is a form: submitting it looks the name up without leaving the page', async () => {
      mockApi([PENDING[0]]);
      renderPanel();
      await screen.findByText('Explore Alula backwards.');
      expect(fireEvent.submit(nameBox('Alex', 'Root').closest('form')!)).toBe(false);
    });

    it("says what the friend typed only when the owner's name is another game, not another spelling", async () => {
      mockApi([PENDING[0]]);
      renderPanel();
      await screen.findByText('Explore Alula backwards.');
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'root' } });
      expect(screen.getByText(/^from Alex: “Mean fun”$/)).toBeInTheDocument();
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Rootz' } });
      expect(screen.getByText(/^from Alex as “Root”: “Mean fun”$/)).toBeInTheDocument();
    });

    it('shows a notice only for an answer that needs one, and no empty line when there is nothing to say', async () => {
      mockApi([PENDING[0]]);
      renderPanel();
      await screen.findByText('Explore Alula backwards.');
      const li = rowOf('Alex', 'Root');
      expect(li.querySelector('.notice')).toBeNull();
      expect(Array.from(li.querySelectorAll('p')).filter((p) => p.textContent === '')).toEqual([]);
      expect(li.querySelector('.empty\\:hidden')!.children).toHaveLength(1);
    });

    it('hides its notice while the name is looked up again, and says the lookup is out', async () => {
      const { held, preview } = heldPreviews();
      mockApi([PENDING[0]], {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      held[0].answer({ outcome: 'NO_MATCH' });
      await screen.findByText(/had no match for “Root”/);
      fireEvent.click(lookUpButton('Alex', 'Root'));
      await waitFor(() => expect(held).toHaveLength(2));
      expect(screen.getByText('Looking up “Root” on BoardGameGeek…')).toBeInTheDocument();
      expect(screen.queryByText(/had no match/)).not.toBeInTheDocument();
      expect(rowOf('Alex', 'Root').querySelector('.notice')).toBeNull();
    });

    it('ignores an answer for a lookup that was set aside, which arrives after it', async () => {
      const { held, preview } = heldPreviews();
      mockApi([PENDING[0]], {}, preview);
      renderPanel();
      await waitFor(() => expect(held).toHaveLength(1));
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root: Marauder' } });
      fireEvent.submit(nameBox('Alex', 'Root').closest('form')!);
      await waitFor(() => expect(held).toHaveLength(2));
      expect(held[0].signal?.aborted).toBe(true);
      held[0].answer({ outcome: 'FOUND', details: FARAWAY });
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByText('Looking up “Root: Marauder” on BoardGameGeek…')).toBeInTheDocument();
      expect(screen.queryByText('Explore Alula backwards.')).not.toBeInTheDocument();
      held[1].answer({ outcome: 'FOUND', details: { ...FARAWAY, desc: 'The right one.' } });
      expect(await screen.findByText('The right one.')).toBeInTheDocument();
      expect(screen.queryByText(/^Looking up/)).not.toBeInTheDocument();
    });

    it('asks to look a corrected name up only while that is something to do', async () => {
      const { held, preview } = heldPreviews();
      mockApi([PENDING[0]], {}, preview);
      renderPanel();
      const hint = 'Look the corrected name up to check its details; Approve does that first.';
      await waitFor(() => expect(held).toHaveLength(1));
      // Not renamed, and the friend's own lookup is out.
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      held[0].answer({ outcome: 'NO_MATCH' });
      await screen.findByText(/had no match for “Root”/);
      // Renamed: the lookup was for the old name.
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root 2' } });
      expect(screen.getByText(hint)).toBeInTheDocument();
      // Renamed and its lookup out.
      fireEvent.click(lookUpButton('Alex', 'Root'));
      await waitFor(() => expect(held).toHaveLength(2));
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      // Renamed and looked up.
      held[1].answer({ outcome: 'NO_MATCH' });
      await screen.findByText(/had no match for “Root 2”/);
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
    });

    it('does not ask for a lookup of the name as it came, nor of one that was refused as listed', async () => {
      const hint = 'Look the corrected name up to check its details; Approve does that first.';
      mockApi([PENDING[0]], {}, gqlError('owner sign-in required'));
      renderPanel();
      await screen.findByText('owner sign-in required');
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root 2' } });
      expect(screen.getByText(hint)).toBeInTheDocument();
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: 'Root' } });
      // Back to the name as it came, with no answer for it and no error.
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      fireEvent.change(nameBox('Alex', 'Root'), { target: { value: WISHLIST[0].name } });
      expect(screen.getByText(hint)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: `Approve ${WISHLIST[0].name}` }));
      expect(screen.getByText(`${WISHLIST[0].name} is already on the wishlist.`)).toBeInTheDocument();
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
    });
  });

  describe('the add form', () => {
    it('says nothing until there is something to say', async () => {
      mockApi([]);
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      expect(within(form).getByRole('status').textContent).toBe('');
      expect(within(form).getByRole('button', { name: 'Look up' })).toBeEnabled();
    });

    it('is a form: submitting it looks the name up without leaving the page', async () => {
      mockApi([]);
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      expect(fireEvent.submit(form)).toBe(false);
    });

    it('shows a lookup under way and an add under way, and takes no second submit meanwhile', async () => {
      const lookup = gate<unknown>();
      const add = gate<unknown>();
      const spy = stubGraphql({
        PendingSuggestions: () => ({ pendingSuggestions: [] }),
        PreviewGame: () => lookup.promise,
        AddGame: () => add.promise,
      });
      renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      const button = await within(form).findByRole('button', { name: 'Looking up…' });
      expect(button).toBeDisabled();
      fireEvent.submit(form);
      expect(sent(spy)).toEqual([{ op: 'PreviewGame', game: 'Faraway' }]);
      lookup.resolve({ previewGame: { outcome: 'FOUND', details: FARAWAY, matches: null } });

      fireEvent.click(await within(form).findByRole('button', { name: 'Add to wishlist' }));
      const adding = await within(form).findByRole('button', { name: 'Adding…' });
      expect(adding).toBeDisabled();
      fireEvent.submit(form);
      expect(sent(spy).map((o) => o.op)).toEqual(['PreviewGame', 'AddGame']);
      add.resolve({ addGame: { lookup: null } });
      await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('Faraway is on the wishlist.'));
    });

    it('adds the name and note trimmed, remembers the name, and empties the form for the next game', async () => {
      const spy = mockApi([]);
      const reload = renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.change(within(form).getByLabelText('Added by'), { target: { value: '  Sam  ' } });
      fireEvent.change(within(form).getByLabelText(/Note/), { target: { value: '  Short and sweet  ' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      fireEvent.click(await within(form).findByRole('button', { name: 'Add to wishlist' }));
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(sent(spy)[1]).toMatchObject({ op: 'AddGame', game: 'Faraway', name: 'Sam', note: 'Short and sweet' });
      expect(getDisplayName()).toBe('Sam');
      expect(within(form).getByLabelText(/Note/)).toHaveValue('');
      expect(within(form).getByLabelText('Game')).toHaveValue('');
      // The answer was for that game: asking for it again looks it up again.
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      expect(within(form).getByRole('button', { name: 'Look up' })).toBeInTheDocument();
      expect(within(form).queryByText('Explore Alula backwards.')).not.toBeInTheDocument();
    });

    it('keeps what was typed when the add fails, and says only the failure', async () => {
      mockApi([], gqlError('Faraway is already on the list'));
      const reload = renderPanel();
      const form = await screen.findByRole('form', { name: 'Add a game' });
      fireEvent.change(within(form).getByLabelText('Game'), { target: { value: 'Faraway' } });
      fireEvent.change(within(form).getByLabelText(/Note/), { target: { value: 'Keep me' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Look up' }));
      fireEvent.click(await within(form).findByRole('button', { name: 'Add to wishlist' }));
      await waitFor(() => expect(within(form).getByRole('status').textContent).toBe('Faraway is already on the list'));
      expect(within(form).getByLabelText(/Note/)).toHaveValue('Keep me');
      expect(within(form).getByLabelText('Game')).toHaveValue('Faraway');
      expect(getDisplayName()).toBeNull();
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
