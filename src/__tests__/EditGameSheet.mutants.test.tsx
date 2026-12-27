import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import EditGameSheet from '../components/EditGameSheet';
import { GamesContext } from '../context/gamesContextValue';
import { fromWishlist, type EditTarget } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { stubGraphql } from './helpers/graphqlFetch';
import { swipeAway } from './helpers/swipeAway';
import { stubMatchMedia } from './helpers/stubMatchMedia';

const item: WishlistItem = {
  id: 'root',
  name: 'Root',
  desc: 'Woodland war.',
  blurb: 'Woodland war.',
  short: 'A woodland war.',
  yt: '',
  players: '2–4',
  min: 2,
  max: 4,
  dur: '60–90 min',
  mins: 90,
  kw: ['strategy'],
  type: 'strategy',
  awards: [],
  source: 'owner',
  bgg: 237182,
  detail: [],
};

const stubs = {
  DraftWriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
  WriteUpDraft: () => ({ writeUpDraft: null }),
  GameCards: () => ({ gameCards: [] }),
};

function renderSheet(target: EditTarget = fromWishlist(item)) {
  const onClose = vi.fn();
  render(
    <section id="collection">
      <h2 tabIndex={-1} data-focus-target="title">
        Wishlist
      </h2>
      <GamesContext.Provider
        value={{
          wishlist: [],
          bgg: new Map(),
          collection: [],
          comingSoon: [],
          collectionStatus: 'loaded',
          cardsStatus: 'loaded',
          loaded: true,
          failed: false,
          reload: () => {},
        }}
      >
        <EditGameSheet target={target} onClose={onClose} />
      </GamesContext.Provider>
    </section>,
  );
  return { onClose, sheet: screen.getByRole('dialog', { name: `Edit ${target.name}` }) };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EditGameSheet short description', () => {
  it('leaves its height to the browser where it sizes a field to its text', () => {
    stubGraphql(stubs);
    vi.spyOn(CSS, 'supports').mockImplementation((what: string) => what === 'field-sizing: content');
    const { sheet } = renderSheet();
    const short = within(sheet).getByRole('textbox', { name: 'Short description' });
    expect(short.style.height).toBe('');
  });

  it('grows to its text: scroll height plus the border, measured from auto', () => {
    stubGraphql(stubs);
    vi.spyOn(CSS, 'supports').mockReturnValue(false);
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLTextAreaElement,
    ) {
      // Only a field reset to auto reads its true content height.
      return this.style.height === 'auto' ? 40 + this.value.length : 999;
    });
    vi.spyOn(HTMLTextAreaElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
    vi.spyOn(HTMLTextAreaElement.prototype, 'clientHeight', 'get').mockReturnValue(44);
    const { sheet } = renderSheet();
    const short = within(sheet).getByRole('textbox', { name: 'Short description' });
    expect(short.style.height).toBe(`${40 + 'A woodland war.'.length + 6}px`);
    fireEvent.change(short, { target: { value: 'Woods.' } });
    expect(short.style.height).toBe(`${40 + 'Woods.'.length + 6}px`);
  });
});

describe('EditGameSheet awards', () => {
  it("counts only the owner's own awards besides BoardGameGeek's, once each", () => {
    stubGraphql(stubs);
    const awards = [
      { name: 'Spiel des Jahres', year: 2019, result: 'Winner' },
      { name: 'My Pick', year: 2020, result: 'Nominee', own: true },
    ];
    const { sheet } = renderSheet({ ...fromWishlist(item), awards });
    expect(within(sheet).getByText('1 win · 1 nomination')).toBeInTheDocument();
  });

  it('cannot generate for a game that is not matched on BoardGameGeek', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined }));
    expect(within(sheet).getByRole('button', { name: 'Generate awards' })).toBeDisabled();
    cleanup();
    const matched = renderSheet().sheet;
    expect(within(matched).getByRole('button', { name: 'Generate awards' })).toBeEnabled();
  });
});

describe('EditGameSheet Arrives', () => {
  it('asks for the date picker where there is one, and does nothing where there is not', () => {
    stubGraphql(stubs);
    expect('showPicker' in HTMLInputElement.prototype).toBe(false);
    const { sheet } = renderSheet({ ...fromWishlist(item), place: 'arriving', arriving: '2026-12-24' });
    const errors = vi.fn();
    window.addEventListener('error', errors);
    fireEvent.click(within(sheet).getByLabelText('Arrives'));
    window.removeEventListener('error', errors);
    expect(errors).not.toHaveBeenCalled();
    expect(within(sheet).getByLabelText('Arrives')).toHaveValue('2026-12-24');
  });
});

describe('EditGameSheet generated short line', () => {
  const line = 'Asymmetric factions fight for control of a woodland, each in its own way.';
  const generate = async (typed?: string) => {
    stubGraphql({
      ...stubs,
      DraftWriteUp: () => ({
        draftWriteUp: {
          gameId: 'root',
          createdAt: 1,
          sections: [{ heading: 'The Idea', body: 'War.', unsourced: [], tooLong: [] }],
          short: line,
          shortNote: null,
        },
      }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    const { sheet } = renderSheet();
    const field = within(sheet).getByRole('textbox', { name: 'Short description' });
    if (typed !== undefined) fireEvent.change(field, { target: { value: typed } });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Generate$/ }));
    await screen.findByRole('dialog', { name: 'Write-up: Root' });
    return field;
  };

  it('replaces the line the game came with, even with stray spaces round it', async () => {
    expect(await generate()).toHaveValue(line);
    cleanup();
    expect(await generate('  A woodland war.  ')).toHaveValue(line);
  });

  it('keeps a line the owner has already written', async () => {
    const field = await generate('My own line.');
    await waitFor(() => expect(field).toHaveValue('My own line.'));
  });
});

describe('EditGameSheet closing', () => {
  it('stays open while a save is in flight, then closes when it lands', async () => {
    let finish!: (answer: unknown) => void;
    stubGraphql({ ...stubs, EditGame: () => new Promise((resolve) => (finish = resolve)) });
    const { sheet, onClose } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Branch' } });
    fireEvent.submit(within(sheet).getByRole('form', { name: 'Game details' }));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Saving…' })).toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit game' }));
    expect(onClose).not.toHaveBeenCalled();
    finish({ editGame: { id: 'root' } });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('brings a swiped sheet back while a save is in flight', async () => {
    stubMatchMedia(true);
    stubGraphql({ ...stubs, EditGame: () => new Promise(() => {}) });
    const { sheet, onClose } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Branch' } });
    fireEvent.submit(within(sheet).getByRole('form', { name: 'Game details' }));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Saving…' })).toBeDisabled());
    swipeAway(sheet);
    expect(sheet.style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('closes at once when nothing is saving', () => {
    stubGraphql(stubs);
    const { onClose } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit game' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
