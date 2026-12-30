// EditGameSheet, saving again after a refused move (split from EditGameSheet.test.tsx).
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import EditGameSheet from '../components/EditGameSheet';
import { GamesContext } from '../context/gamesContextValue';
import { fromWishlist, type EditTarget } from '../utils/editTarget';
import type { KeywordId, WishlistItem } from '../data/types';
import { KW } from '../data/keywords';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { buttonIn, press } from './helpers/buttons';

// The one edit sheet (#456): any game, wherever it lives.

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
  dur: '1–1.5 hrs',
  mins: 90,
  kw: ['strategy'],
  type: 'strategy',
  awards: [],
  source: 'owner',
  bgg: 237182,
  detail: [],
};

function renderSheet(target: EditTarget = fromWishlist(item)) {
  const reload = vi.fn();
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
          reload,
        }}
      >
        <EditGameSheet target={target} onClose={onClose} />
      </GamesContext.Provider>
    </section>,
  );
  return { reload, onClose, sheet: screen.getByLabelText(`Edit ${target.name}`, { selector: '[role="dialog"]' }) };
}

const stubs = {
  DraftWriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
  WriteUpDraft: () => ({ writeUpDraft: null }),
  GameCards: () => ({ gameCards: [] }),
};

describe('EditGameSheet, saving again after a refused move', () => {
  afterEach(() => vi.restoreAllMocks());

  const refusing = {
    ...stubs,
    EditGame: () => ({ editGame: { id: 'root' } }),
    MoveGame: () => gqlError('Not now', 'CONFLICT', 409),
  };
  const sent = (spy: ReturnType<typeof stubGraphql>, operation: string) =>
    operations(spy).filter((o) => o.operationName === operation);
  const found = (over: object = {}) => ({
    bggId: 5,
    name: 'Root',
    year: 2018,
    min: 3,
    max: 5,
    mins: 100,
    desc: '  A new line.  ',
    kw: [],
    img: '/art/picked.webp',
    weight: null,
    section: 'two-player',
    summary: 's',
    honours: [],
    ...over,
  });
  const preview = (details: object) => ({
    PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details, matches: null } }),
  });
  const pickGame = async (sheet: HTMLElement) => {
    press(sheet, /^BoardGameGeek/);
    const link = screen.getByLabelText('BoardGameGeek', { selector: '[role="dialog"]' });
    fireEvent.submit(within(link).getByRole('searchbox').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Use Root/ }));
  };
  const soon = (sheet: HTMLElement) => fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
  /** Saves, and waits for the move's refusal: `times` is how many moves have been tried. */
  const saveRefused = async (sheet: HTMLElement, spy: ReturnType<typeof stubGraphql>, times: number) => {
    press(sheet, 'Save');
    await waitFor(() => expect(sent(spy, 'MoveGame')).toHaveLength(times));
    await waitFor(() => expect(buttonIn(sheet, 'Save')).toBeEnabled());
  };
  const step = (sheet: HTMLElement, chip: string, dialog: string, button: string) => {
    press(sheet, chip);
    const open = screen.getByLabelText(dialog, { selector: '[role="dialog"]' });
    press(open, button);
    press(open, `Close ${dialog}`);
  };

  // The first render in a file compiles the code it draws, which no one test should be timed with.
  beforeAll(async () => {
    const spy = stubGraphql(refusing);
    const { sheet } = renderSheet();
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    cleanup();
    vi.restoreAllMocks();
  });

  it('sends none of the typed fields a second time', async () => {
    const spy = stubGraphql(refusing);
    const { sheet } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: '  Branch  ' } });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
      target: { value: '  Woods.  ' },
    });
    step(sheet, '2–4 players', 'Players', 'More most');
    step(sheet, '1–1.5 hrs', 'Minutes', 'More longest');
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it.each([
    ['only the fewest players', '2–4 players', 'Players', 'Less fewest', { min: 1, max: 4 }],
    ['only the most players', '2–4 players', 'Players', 'More most', { min: 2, max: 5 }],
    ['only the shortest time', '1–1.5 hrs', 'Minutes', 'More shortest', { from: 65, mins: 90 }],
    ['only the longest time', '1–1.5 hrs', 'Minutes', 'More longest', { from: 60, mins: 95 }],
  ])('sends %s, as a pair', async (_, chip, dialog, button, details) => {
    const spy = stubGraphql(refusing);
    const { sheet } = renderSheet();
    step(sheet, chip, dialog, button);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent(spy, 'EditGame')).toHaveLength(1));
    expect(sent(spy, 'EditGame')[0].variables).toEqual({ id: 'root', details });
  });

  it('closes on an unchanged Save without asking the server or reloading', () => {
    const spy = stubGraphql(refusing);
    const { sheet, onClose, reload } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(sent(spy, 'EditGame')).toHaveLength(0);
  });

  it('sends neither a description nor a short line that only spaces set apart', async () => {
    const spy = stubGraphql(refusing);
    const { sheet, onClose } = renderSheet({ ...fromWishlist(item), desc: '  Long words.  ' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
      target: { value: 'A woodland war.  ' },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent(spy, 'EditGame')).toHaveLength(0);
  });

  it('keeps a picked game’s trimmed description, and does not send the pick again', async () => {
    const spy = stubGraphql({ ...refusing, ...preview(found()) });
    const { sheet } = renderSheet();
    await pickGame(sheet);
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    expect(sent(spy, 'EditGame')[0].variables).toMatchObject({ details: { desc: 'A new line.', bgg: '5' } });
    await saveRefused(sheet, spy, 2);
    // Picked again, it is what the game now has.
    await pickGame(sheet);
    await saveRefused(sheet, spy, 3);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it('sends a role-playing item once, and the old board game again when it is picked back', async () => {
    let next = found({ bggId: 9, rpg: true });
    const spy = stubGraphql({
      ...refusing,
      PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details: next, matches: null } }),
    });
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: 5 }));
    await pickGame(sheet);
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
    next = found({ bggId: 5 });
    await pickGame(sheet);
    await saveRefused(sheet, spy, 3);
    expect(sent(spy, 'EditGame')[1].variables).toMatchObject({ details: { bgg: '5' } });
  });

  it('keeps the saved id when nothing was picked', async () => {
    const spy = stubGraphql({ ...refusing, ...preview(found()) });
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: 5 }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Branch' } });
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    await pickGame(sheet);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')[1].variables).not.toHaveProperty('details.bgg');
  });

  it('sends a new arrival date once', async () => {
    const spy = stubGraphql(refusing);
    const { sheet } = renderSheet({ ...fromWishlist(item), place: 'arriving', arriving: '2026-12-24' });
    fireEvent.change(within(sheet).getByLabelText('Arrives'), { target: { value: '2026-12-31' } });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    await saveRefused(sheet, spy, 1);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it.each([
    ['one is taken off and another added', 'swap'],
    ['one is added', 'add'],
  ])('sends the keywords when %s, and only once', async (_, how) => {
    const spy = stubGraphql(refusing);
    const [first, second, third] = Object.keys(KW) as KeywordId[];
    const { sheet } = renderSheet({ ...fromWishlist(item), kw: [first, second] });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Keywords/ }));
    const picker = screen.getByRole('dialog', { name: 'Keywords' });
    const toggle = (id: KeywordId) => fireEvent.click(within(picker).getByRole('button', { name: KW[id] }));
    if (how === 'swap') toggle(second);
    toggle(third);
    fireEvent.keyDown(window, { key: 'Escape' });
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    const kw = how === 'swap' ? [first, third] : [first, second, third];
    expect(sent(spy, 'EditGame')[0].variables).toMatchObject({ details: { kw } });
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it('sends new box art once', async () => {
    const spy = stubGraphql({
      ...refusing,
      BoxArtCovers: () => ({
        boxArtCovers: {
          outcome: 'found',
          covers: [{ imageId: 7, thumbnail: '/t/pic7.jpg', name: 'Edition', year: 2020, main: false }],
        },
      }),
    });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition (2020)' }));
    const image = (await screen.findByRole('slider')).querySelector('img')!;
    Object.defineProperty(image, 'naturalWidth', { value: 600 });
    Object.defineProperty(image, 'naturalHeight', { value: 900 });
    fireEvent.load(image);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it('sends a new award once', async () => {
    const spy = stubGraphql(refusing);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /Open the awards for Root/ }));
    const awards = screen.getByRole('dialog', { name: 'Awards for Root' });
    fireEvent.click(within(awards).getByRole('button', { name: 'Add award' }));
    const add = screen.getByRole('dialog', { name: 'Add award' });
    fireEvent.change(within(add).getByLabelText('Award'), { target: { value: 'Golden Geek' } });
    fireEvent.change(within(add).getByLabelText('Year'), { target: { value: '2019' } });
    fireEvent.click(within(add).getByRole('button', { name: 'Add' }));
    fireEvent.click(within(awards).getByRole('button', { name: 'Done' }));
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    await saveRefused(sheet, spy, 2);
    expect(sent(spy, 'EditGame')).toHaveLength(1);
  });

  it('still asks before leaving when only the move was refused', async () => {
    const spy = stubGraphql(refusing);
    const { sheet, onClose } = renderSheet();
    soon(sheet);
    await saveRefused(sheet, spy, 1);
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit game' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not ask over a date typed for a move since taken back', () => {
    stubGraphql(refusing);
    const { sheet, onClose } = renderSheet();
    soon(sheet);
    fireEvent.change(within(sheet).getByLabelText('Arrives'), { target: { value: '2026-12-31' } });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Wishlist' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit game' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
