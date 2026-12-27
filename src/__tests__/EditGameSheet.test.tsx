import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import EditGameSheet from '../components/EditGameSheet';
import { GamesContext } from '../context/gamesContextValue';
import { fromGame, fromWishlist, minutesChip, minutesFrom, playersChip, type EditTarget } from '../utils/editTarget';
import type { KeywordId, WishlistItem } from '../data/types';
import { KW } from '../data/keywords';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { ANSWERED } from './helpers/collection';
import { collectionGame } from '../data/collection';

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
  return { reload, onClose, sheet: screen.getByRole('dialog', { name: `Edit ${target.name}` }) };
}

/** Changes something, so Save has an edit to send. */
const touch = (sheet: HTMLElement) =>
  fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
    target: { value: 'War in the woods.' },
  });

const stubs = {
  DraftWriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
  WriteUpDraft: () => ({ writeUpDraft: null }),
  GameCards: () => ({ gameCards: [] }),
};

describe('the edit helpers', () => {
  it('say players and minutes as the chips do', () => {
    expect(playersChip(2, 4)).toBe('2–4 players');
    expect(playersChip(2, 2)).toBe('2 players');
    expect(playersChip(1, 1)).toBe('1 player');
    expect(playersChip(3, 99)).toBe('3+ players');
    expect(minutesChip(30, 45)).toBe('30–45 min');
    expect(minutesChip(45, 45)).toBe('45 min');
    expect(minutesChip(0, 0)).toBe('Time');
    expect(minutesFrom('30–45 min', 45)).toBe(30);
    expect(minutesFrom('45 min', 45)).toBe(45);
    expect(minutesChip(60, 90)).toBe('1–1.5 hrs');
    expect(minutesFrom('1–8 hrs', 480)).toBe(60);
    expect(minutesFrom('2–4 hrs', 240)).toBe(120);
  });
});

describe('EditGameSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the game: its name as the title, a chip each for players and minutes, and where it lives', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Root');
    expect(within(sheet).getByRole('button', { name: '2–4 players' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '1–1.5 hrs' })).toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: 'Wishlist' })).toBeChecked();
    expect(within(sheet).getByRole('textbox', { name: 'Short description' })).toHaveValue('A woodland war.');
    // Matched to BoardGameGeek: the link icon says so.
    expect(within(sheet).getByRole('button', { name: /BoardGameGeek: matched/ })).toBeInTheDocument();
    // Arrives belongs to Coming soon alone.
    expect(within(sheet).queryByLabelText('Arrives')).not.toBeInTheDocument();
  });

  it('shows a saved role-playing item as matched when the sheet opens, without a board-game id', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined, rpg: 118267 }));
    expect(within(sheet).getByRole('button', { name: 'BoardGameGeek: matched (rpg item 118267)' })).toBeInTheDocument();
    // Awards still need a board-game id.
    expect(within(sheet).getByText('Match on BoardGameGeek first')).toBeInTheDocument();
  });

  it('says a game is not matched yet when it has no BoardGameGeek entry', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined }));
    expect(within(sheet).getByRole('button', { name: 'BoardGameGeek: not matched yet' })).toBeInTheDocument();
  });

  it('puts the BoardGameGeek link right after the title, on the title’s line, and not among the chips', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    const title = within(sheet).getByRole('textbox', { name: 'Name' });
    const link = within(sheet).getByRole('button', { name: /^BoardGameGeek/ });
    expect(title.nextElementSibling).toBe(link);
    expect(link.parentElement).toBe(title.parentElement);
    const chips = within(sheet).getByRole('button', { name: '2–4 players' }).parentElement!;
    expect(chips).not.toContainElement(link);
    expect(chips.children).toHaveLength(2);
    // Still a 32px circle with a 44px tap area, opening the link sheet.
    expect(link).toHaveClass('size-8', 'rounded-full');
    expect(link).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(link);
    expect(screen.getByRole('dialog', { name: 'BoardGameGeek' })).toBeInTheDocument();
  });

  it('steps players and minutes in small sheets, the low end never over the high one', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '2–4 players' }));
    const players = screen.getByRole('dialog', { name: 'Players' });
    fireEvent.click(within(players).getByRole('button', { name: 'Less most' }));
    fireEvent.click(within(players).getByRole('button', { name: 'Less most' }));
    fireEvent.click(within(players).getByRole('button', { name: 'Less most' }));
    // Most went 4, 3, 2, then 1 drags Fewest down with it.
    expect(within(players).getByRole('group', { name: 'Most' })).toHaveTextContent('1');
    expect(within(players).getByRole('group', { name: 'Fewest' })).toHaveTextContent('1');
    fireEvent.click(within(players).getByRole('button', { name: 'Close Players' }));
    expect(within(sheet).getByRole('button', { name: '1 player' })).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole('button', { name: '1–1.5 hrs' }));
    const minutes = screen.getByRole('dialog', { name: 'Minutes' });
    fireEvent.click(within(minutes).getByRole('button', { name: 'More shortest' }));
    expect(within(minutes).getByRole('group', { name: 'Shortest' })).toHaveTextContent('65');
  });

  it('offers only the places from the game’s own onward, and Arrives under Coming soon', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    expect(within(sheet).getByRole('radio', { name: 'Coming soon' })).toBeChecked();
    expect(within(sheet).getByLabelText('Arrives')).toHaveValue('');
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    expect(within(sheet).queryByLabelText('Arrives')).not.toBeInTheDocument();
  });

  it('says what a game still needs before it can move on', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet({ ...fromWishlist(item), max: 0, mins: 0 });
    expect(within(sheet).queryByText(/^Needs/)).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    expect(within(sheet).getByText('Needs players, minutes, box art first')).toBeInTheDocument();
  });

  it('saves the edit, then moves the game to Coming soon with its date, and hands focus to the list', async () => {
    const spy = stubGraphql({
      ...stubs,
      EditGame: () => ({ editGame: { id: 'root' } }),
      MoveGame: () => ({ moveGame: { id: 'root', status: 'ARRIVING' } }),
    });
    const { sheet, reload, onClose } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
      target: { value: 'War in the woods.' },
    });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    fireEvent.change(within(sheet).getByLabelText('Arrives'), { target: { value: '2026-12-24' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const sent = operations(spy).filter((o) => ['EditGame', 'MoveGame'].includes(o.operationName ?? ''));
    expect(sent.map((o) => o.operationName)).toEqual(['EditGame', 'MoveGame']);
    // Only what changed is sent.
    expect(sent[0].variables).toEqual({ id: 'root', details: { short: 'War in the woods.' } });
    // Players and times the owner left alone aren't sent: an hours label ("1–8 hrs") would be rewritten as minutes.
    expect(sent[0].variables).not.toHaveProperty('details.mins');
    expect(sent[0].variables).not.toHaveProperty('details.min');
    expect(sent[1].variables).toEqual({ id: 'root', to: 'ARRIVING', group: undefined, arriving: '2026-12-24' });
    expect(reload).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Wishlist' })).toHaveFocus());
  });

  it('reloads the collection after an edit that moves nothing, then closes', async () => {
    stubGraphql({ ...stubs, EditGame: () => ({ editGame: { id: 'root' } }) });
    const { sheet, reload, onClose } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
      target: { value: 'War in the woods.' },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the edit and says why when the move is refused', async () => {
    stubGraphql({
      ...stubs,
      EditGame: () => ({ editGame: { id: 'root' } }),
      MoveGame: () => gqlError('Root needs its box art before it can move: edit it first', 'CONFLICT', 409),
    });
    const { sheet, onClose, reload } = renderSheet();
    touch(sheet);
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      "Saved, but it didn't move: Root needs its box art",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalled();
  });

  it('shows a refused edit and moves nothing', async () => {
    const spy = stubGraphql({ ...stubs, EditGame: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    const { sheet, onClose } = renderSheet();
    touch(sheet);
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('owner sign-in required');
    expect(operations(spy).some((o) => o.operationName === 'MoveGame')).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sends a new date for a game already on its way, and none when it is unchanged', async () => {
    const spy = stubGraphql({ ...stubs, EditGame: () => ({ editGame: { id: 'root' } }) });
    const target = fromGame(
      collectionGame({
        ...ANSWERED[0],
        id: 'root',
        name: 'Root',
        status: 'ARRIVING',
        arriving: '2026-12-24',
        detail: [],
        rulebooks: [],
        subgames: [],
      }),
    );
    const { sheet, onClose } = renderSheet(target);
    expect(within(sheet).getByRole('radio', { name: 'Coming soon' })).toBeChecked();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // Nothing changed, so nothing is sent.
    expect(operations(spy).some((o) => o.operationName === 'EditGame')).toBe(false);
    fireEvent.change(within(sheet).getByLabelText('Arrives'), { target: { value: '2026-12-31' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(
      operations(spy)
        .filter((o) => o.operationName === 'EditGame')
        .at(-1)?.variables,
    ).toMatchObject({
      arriving: '2026-12-31',
    });
  });

  it('generates the descriptions only when Generate is tapped: the short line fills the field, unsaved until Save', async () => {
    const line = 'Asymmetric factions fight for control of a woodland, each in its own way.';
    const spy = stubGraphql({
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
      EditGame: () => ({ editGame: { id: 'root' } }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    const { sheet, onClose } = renderSheet();
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'WriteUpDraft')).toBe(true));
    // Nothing was generated by opening the sheet.
    expect(operations(spy).some((o) => o.operationName === 'DraftWriteUp')).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate' }));
    expect(await screen.findByRole('dialog', { name: 'Write-up: Root' })).toBeInTheDocument();
    expect(within(sheet).getByRole('textbox', { name: 'Short description' })).toHaveValue(line);
    // Not saved yet.
    expect(operations(spy).some((o) => o.operationName === 'EditGame')).toBe(false);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Write-up: Root' })).not.toBeInTheDocument());
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(operations(spy).find((o) => o.operationName === 'EditGame')?.variables).toMatchObject({
      details: { short: line },
    });
  });

  it('finds the rulebook only when Find is tapped, and shows it is searching', async () => {
    const spy = stubGraphql({
      ...stubs,
      StartFillIn: () => ({
        startFillIn: { available: true, state: 'RUNNING', url: 'https://github.com/x/actions/runs/1', jobs: [] },
      }),
    });
    const { sheet } = renderSheet();
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Find' })).toBeEnabled());
    expect(operations(spy).some((o) => o.operationName === 'StartFillIn')).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Find' }));
    await waitFor(() => expect(within(sheet).queryByRole('button', { name: 'Find' })).not.toBeInTheDocument());
    expect(operations(spy).some((o) => o.operationName === 'StartFillIn')).toBe(true);
  });

  it('shows a published rulebook as on the site, with nothing to find', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet({ ...fromWishlist(item), rules: 'https://x/rules/root.pdf', rulesBytes: 2097152 });
    expect(within(sheet).getByText(/On the site/)).toHaveTextContent('2.0 MB');
    expect(within(sheet).queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
  });

  it('closes on Escape, the topmost sheet first', () => {
    stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '2–4 players' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Players' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('keeps the low end of players and minutes under the high one, whichever is pushed past', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '2–4 players' }));
    const players = screen.getByRole('dialog', { name: 'Players' });
    for (let i = 0; i < 3; i++) fireEvent.click(within(players).getByRole('button', { name: 'More fewest' }));
    expect(within(players).getByRole('group', { name: 'Most' })).toHaveTextContent('5');
    for (let i = 0; i < 4; i++) fireEvent.click(within(players).getByRole('button', { name: 'Less most' }));
    expect(within(players).getByRole('group', { name: 'Fewest' })).toHaveTextContent('1');
    fireEvent.click(within(players).getByRole('button', { name: 'Done' }));
    expect(within(sheet).getByRole('button', { name: '1 player' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: '1–1.5 hrs' }));
    const minutes = screen.getByRole('dialog', { name: 'Minutes' });
    for (let i = 0; i < 7; i++) fireEvent.click(within(minutes).getByRole('button', { name: 'More shortest' }));
    expect(within(minutes).getByRole('group', { name: 'Longest' })).toHaveTextContent('95');
    for (let i = 0; i < 10; i++) fireEvent.click(within(minutes).getByRole('button', { name: 'Less longest' }));
    expect(within(minutes).getByRole('group', { name: 'Shortest' })).toHaveTextContent('45');
    fireEvent.click(within(minutes).getByRole('button', { name: 'Done' }));
    expect(within(sheet).getByRole('button', { name: '45 min' })).toBeInTheDocument();
  });

  it('keeps the name on one line: a new line from the keyboard is ignored or turned into a space', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    const name = within(sheet).getByLabelText('Name');
    expect(fireEvent.keyDown(name, { key: 'Enter' })).toBe(false);
    fireEvent.change(name, { target: { value: 'Root\nSecond' } });
    expect(name).toHaveValue('Root Second');
  });

  it('fills players, time and the line from the game picked at BoardGameGeek', async () => {
    stubGraphql({
      ...stubs,
      PreviewGame: () => ({
        previewGame: {
          outcome: 'FOUND',
          details: {
            bggId: 5,
            name: 'Root',
            year: 2018,
            min: 3,
            max: 5,
            mins: 60,
            desc: 'A new line.',
            kw: [],
            img: null,
            weight: null,
            section: 'two-player',
            summary: 's',
            honours: [],
          },
          matches: null,
        },
      }),
    });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^BoardGameGeek/ }));
    const link = screen.getByRole('dialog', { name: 'BoardGameGeek' });
    fireEvent.submit(within(link).getByRole('searchbox').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Use Root/ }));
    expect(screen.queryByRole('dialog', { name: 'BoardGameGeek' })).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '3–5 players' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '1 hr' })).toBeInTheDocument();
  });

  it('switches a keyword on and off in its sheet, and shows the ones on as pills', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Keywords/ }));
    const keywords = screen.getByRole('dialog', { name: 'Keywords' });
    const chips = within(keywords).getAllByRole('button', { pressed: false });
    fireEvent.click(chips[0]);
    expect(within(keywords).getAllByRole('button', { pressed: true })).toHaveLength(2);
    fireEvent.click(within(keywords).getAllByRole('button', { pressed: true })[0]);
    expect(within(keywords).getAllByRole('button', { pressed: true })).toHaveLength(1);
    fireEvent.click(within(keywords).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Keywords' })).not.toBeInTheDocument();
  });

  it('opens the box art picker from the cover, and closes it again', async () => {
    stubGraphql({ ...stubs, BoxArtCovers: () => ({ boxArtCovers: { outcome: 'found', covers: [] } }) });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    const picker = await screen.findByRole('dialog', { name: /Box art/ });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(picker).not.toBeInTheDocument());
  });
});

describe('EditGameSheet, after a refused move', () => {
  it('sends a field changed back, the saved one being the baseline', async () => {
    const sent: unknown[] = [];
    stubGraphql({
      ...stubs,
      EditGame: (vars) => {
        sent.push(vars);
        return { editGame: { id: 'root' } };
      },
      MoveGame: () => gqlError('Not now', 'CONFLICT', 409),
    });
    const { sheet } = renderSheet();
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    const was = (name as HTMLTextAreaElement).value;
    fireEvent.change(name, { target: { value: 'Branch' } });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(sheet).findByRole('alert');
    fireEvent.change(name, { target: { value: was } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ game: was });
  });
});

describe('EditGameSheet, what it sends and shows', () => {
  afterEach(() => vi.restoreAllMocks());

  const editStubs = { ...stubs, EditGame: () => ({ editGame: { id: 'root' } }) };
  const edits = (spy: ReturnType<typeof stubGraphql>) => operations(spy).filter((o) => o.operationName === 'EditGame');
  const moves = (spy: ReturnType<typeof stubGraphql>) => operations(spy).filter((o) => o.operationName === 'MoveGame');
  const detailsOf = (spy: ReturnType<typeof stubGraphql>) =>
    (edits(spy).at(-1)?.variables as { details: Record<string, unknown> }).details;
  const save = (sheet: HTMLElement) => fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
  const found = (over: object = {}) => ({
    bggId: 5,
    name: 'Root',
    year: 2018,
    min: 3,
    max: 5,
    mins: 100,
    desc: 'A new line.',
    kw: [],
    img: '/art/picked.webp',
    weight: null,
    section: 'two-player',
    summary: 's',
    honours: [],
    ...over,
  });
  const pickGame = async (sheet: HTMLElement, details: object) => {
    fireEvent.click(within(sheet).getByRole('button', { name: /^BoardGameGeek/ }));
    const link = screen.getByRole('dialog', { name: 'BoardGameGeek' });
    fireEvent.submit(within(link).getByRole('searchbox').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Use Root/ }));
    expect(details).toBeDefined();
  };
  const preview = (details: object) => ({
    PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details, matches: null } }),
  });

  it('is a modal dialog only a script focuses, and draws the link icon', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(sheet).toHaveAttribute('tabindex', '-1');
    expect(
      within(sheet)
        .getByRole('button', { name: /^BoardGameGeek/ })
        .querySelector('svg'),
    ).not.toBeNull();
  });

  it('sends only what changed, trimmed: no untouched name, description, keywords, id or art', async () => {
    const spy = stubGraphql(editStubs);
    const { sheet, onClose } = renderSheet();
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    // Spaces alone are no change: nothing is sent.
    fireEvent.change(name, { target: { value: '  Root  ' } });
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(edits(spy)).toHaveLength(0);
    fireEvent.change(name, { target: { value: '  Branch  ' } });
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(edits(spy)[0].variables).toEqual({ id: 'root', game: 'Branch' });
    fireEvent.change(name, { target: { value: 'Root' } });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Short description' }), {
      target: { value: '  Woods.  ' },
    });
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(3));
    expect(edits(spy)[1].variables).toEqual({ id: 'root', details: { short: 'Woods.' } });
  });

  it('takes players, time, the line and the id from a game picked at BoardGameGeek, and sends them', async () => {
    const spy = stubGraphql({ ...editStubs, ...preview(found()) });
    const { sheet, onClose } = renderSheet();
    await pickGame(sheet, found());
    expect(within(sheet).getByRole('button', { name: '3–5 players' })).toBeInTheDocument();
    // The shortest was 60 and the new game's only time is 100: both ends follow it.
    expect(within(sheet).getByRole('button', { name: '100 min' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'BoardGameGeek: matched (5)' })).toBeInTheDocument();
    expect(sheet.querySelector('img')).toHaveAttribute('src', '/art/picked.webp');
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(detailsOf(spy)).toMatchObject({ min: 3, max: 5, mins: 100, from: 100, desc: 'A new line.', bgg: '5' });
  });

  it('turns the link icon green for a role-playing item picked at BoardGameGeek, which keeps no id', async () => {
    stubGraphql({ ...editStubs, ...preview(found({ rpg: true })) });
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined }));
    await pickGame(sheet, found({ rpg: true }));
    expect(within(sheet).getByRole('button', { name: 'BoardGameGeek: matched (rpg item 5)' })).toBeInTheDocument();
    // Awards need a board-game id, which the item doesn't have.
    expect(within(sheet).getByText('Match on BoardGameGeek first')).toBeInTheDocument();
  });

  it('sends no BoardGameGeek id when the game picked is the one it has', async () => {
    const spy = stubGraphql({ ...editStubs, ...preview(found({ bggId: 237182 })) });
    const { sheet, onClose } = renderSheet();
    await pickGame(sheet, found());
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(detailsOf(spy)).toMatchObject({ desc: 'A new line.' });
    expect(detailsOf(spy)).not.toHaveProperty('bgg');
  });

  it('sends the cover framed in the box art picker, and shows it on the sheet', async () => {
    const spy = stubGraphql({
      ...editStubs,
      BoxArtCovers: () => ({
        boxArtCovers: {
          outcome: 'found',
          covers: [{ imageId: 7, thumbnail: '/t/pic7.jpg', name: 'Edition', year: 2020, main: false }],
        },
      }),
    });
    const { sheet, onClose } = renderSheet();
    expect(sheet.querySelector('img')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition (2020)' }));
    const frame = await screen.findByRole('slider');
    const image = frame.querySelector('img')!;
    Object.defineProperty(image, 'naturalWidth', { value: 600 });
    Object.defineProperty(image, 'naturalHeight', { value: 900 });
    fireEvent.load(image);
    expect(sheet.querySelector('img')).toHaveAttribute('src', '/t/pic7.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Box art' })).not.toBeInTheDocument();
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(detailsOf(spy)).toMatchObject({ art: { imageId: 7, zoom: 0.5, x: 0.5, y: 0.2 } });
  });

  it('names the box art picker for the name as typed, or the game’s own when it is blank', async () => {
    stubGraphql({
      ...stubs,
      BoxArtCovers: () => ({
        boxArtCovers: {
          outcome: 'found',
          covers: [{ imageId: 7, thumbnail: '/t/pic7.jpg', name: 'Edition', year: 2020, main: false }],
        },
      }),
    });
    const { sheet } = renderSheet();
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: '  Branch  ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    expect(await screen.findByRole('radiogroup', { name: 'Box art for Branch' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    expect(await screen.findByRole('radiogroup', { name: 'Box art for Root' })).toBeInTheDocument();
  });

  it('closes the BoardGameGeek and minutes sheets from their Done, and shows the cover only when it has one', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet({ ...fromWishlist(item), img: '/art/root.webp' });
    expect(sheet.querySelector('img')).toHaveAttribute('src', '/art/root.webp');
    fireEvent.click(within(sheet).getByRole('button', { name: /^BoardGameGeek/ }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'BoardGameGeek' })).getByRole('button', { name: 'Done' }),
    );
    expect(screen.queryByRole('dialog', { name: 'BoardGameGeek' })).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: '1–1.5 hrs' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Minutes' })).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Minutes' })).not.toBeInTheDocument();
  });

  it('moves only the end that is pushed past the other', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: '2–4 players' }));
    const players = within(screen.getByRole('dialog', { name: 'Players' }));
    fireEvent.click(players.getByRole('button', { name: 'More fewest' }));
    expect(within(sheet).getByRole('button', { name: '3–4 players' })).toBeInTheDocument();
    fireEvent.click(players.getByRole('button', { name: 'Less most' }));
    expect(within(sheet).getByRole('button', { name: '3 players' })).toBeInTheDocument();
    fireEvent.click(players.getByRole('button', { name: 'More most' }));
    fireEvent.click(players.getByRole('button', { name: 'Less fewest' }));
    expect(within(sheet).getByRole('button', { name: '2–4 players' })).toBeInTheDocument();
    fireEvent.click(players.getByRole('button', { name: 'Close Players' }));
    fireEvent.click(within(sheet).getByRole('button', { name: '1–1.5 hrs' }));
    const minutes = within(screen.getByRole('dialog', { name: 'Minutes' }));
    fireEvent.click(minutes.getByRole('button', { name: 'More shortest' }));
    expect(within(sheet).getByRole('button', { name: '65–90 min' })).toBeInTheDocument();
    fireEvent.click(minutes.getByRole('button', { name: 'Less longest' }));
    expect(within(sheet).getByRole('button', { name: '65–85 min' })).toBeInTheDocument();
  });

  it('has an Ideas for tools row for a game coming soon or on the shelf, never a wishlist game', () => {
    stubGraphql(stubs);
    const row = (place: EditTarget['place']) =>
      within(renderSheet({ ...fromWishlist(item), place }).sheet).queryByRole('button', {
        name: /Open the tool ideas for /,
      });
    expect(row('wanted')).toBeNull();
    cleanup();
    expect(row('arriving')).not.toBeNull();
    cleanup();
    expect(row('owned')).not.toBeNull();
  });

  it('offers a game its own place and those after it, and no others', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    const radio = (name: string) => within(sheet).getByRole('radio', { name });
    expect(radio('Wishlist')).toBeEnabled();
    expect(radio('Coming soon')).not.toBeChecked();
    expect(radio('Collection')).not.toBeChecked();
    expect(radio('Coming soon')).toBeEnabled();
    cleanup();
    const onTheWay = renderSheet({ ...fromWishlist(item), place: 'arriving' }).sheet;
    expect(within(onTheWay).getByRole('radio', { name: 'Wishlist' })).toBeDisabled();
    expect(within(onTheWay).getByRole('radio', { name: 'Coming soon' })).toBeEnabled();
    expect(within(onTheWay).getByRole('radio', { name: 'Collection' })).toBeEnabled();
    cleanup();
    const owned = renderSheet({ ...fromWishlist(item), place: 'owned' }).sheet;
    expect(within(owned).getByRole('radio', { name: 'Coming soon' })).toBeDisabled();
    expect(within(owned).getByRole('radio', { name: 'Collection' })).toBeEnabled();
  });

  it('says what is missing for each thing alone, and nothing when it has them all or has not moved', () => {
    stubGraphql(stubs);
    const needs = (over: Partial<EditTarget>, to = 'Collection') => {
      const { sheet } = renderSheet({ ...fromWishlist(item), img: '/art/root.webp', ...over });
      fireEvent.click(within(sheet).getByRole('radio', { name: to }));
      const notice = within(sheet).queryByText(/^Needs/);
      cleanup();
      return notice?.textContent ?? null;
    };
    expect(needs({ max: 0 })).toBe('Needs players first');
    expect(needs({ mins: 0 })).toBe('Needs minutes first');
    expect(needs({ img: undefined })).toBe('Needs box art first');
    expect(needs({})).toBeNull();
    expect(needs({ max: 0 }, 'Wishlist')).toBeNull();
  });

  it('shows the Arrives date as a short day, and none for a date not yet set', () => {
    stubGraphql(stubs);
    const onTheWay = { ...fromWishlist(item), place: 'arriving' as const, arriving: '2026-12-24' };
    const { sheet } = renderSheet(onTheWay);
    expect(within(sheet).getByText('Dec 24')).toBeInTheDocument();
    cleanup();
    const bare = renderSheet({ ...onTheWay, arriving: '' }).sheet;
    expect(within(bare).queryByText(/^[A-Z][a-z]{2} \d+$/)).not.toBeInTheDocument();
    expect(within(bare).getByLabelText('Arrives')).toHaveValue('');
  });

  it('leaves the date out of the edit of a game that is only moving to Coming soon, and out of a move to the collection', async () => {
    const spy = stubGraphql({
      ...editStubs,
      MoveGame: () => ({ moveGame: { id: 'root', status: 'ARRIVING' } }),
    });
    const { sheet, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(edits(spy)).toHaveLength(0);
    expect(moves(spy)[0].variables).toEqual({ id: 'root', to: 'ARRIVING', arriving: null });
    fireEvent.change(within(sheet).getByLabelText('Arrives'), { target: { value: '2026-12-24' } });
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    expect(edits(spy)).toHaveLength(0);
    expect(moves(spy)[1].variables).toEqual({ id: 'root', to: 'OWNED', arriving: null });
  });

  it('holds Save while it saves, says so, and sends once however often it is submitted', async () => {
    let finish!: (answer: unknown) => void;
    const spy = stubGraphql({
      ...stubs,
      EditGame: () => new Promise((resolve) => (finish = resolve)),
    });
    const { sheet, onClose } = renderSheet();
    const form = within(sheet).getByRole('form', { name: 'Game details' });
    touch(sheet);
    expect(fireEvent.submit(form)).toBe(false);
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Saving…' })).toBeDisabled());
    expect(within(sheet).getByRole('button', { name: 'Delete game' })).toBeDisabled();
    fireEvent.submit(form);
    finish({ editGame: { id: 'root' } });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(edits(spy)).toHaveLength(1);
  });

  it('frees Save after a refusal, and clears the error as the next try starts', async () => {
    const second = new Promise(() => undefined);
    let calls = 0;
    stubGraphql({
      ...stubs,
      EditGame: () => {
        calls += 1;
        return calls === 1 ? gqlError('owner sign-in required', 'FORBIDDEN', 403) : second;
      },
    });
    const { sheet } = renderSheet();
    touch(sheet);
    save(sheet);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('owner sign-in required');
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled();
    save(sheet);
    await waitFor(() => expect(calls).toBe(2));
    expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('frees Save after a refused move', async () => {
    stubGraphql({
      ...stubs,
      EditGame: () => ({ editGame: { id: 'root' } }),
      MoveGame: () => gqlError('Not now', 'CONFLICT', 409),
    });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    save(sheet);
    // Nothing else changed, so nothing was saved first.
    expect(await within(sheet).findByRole('alert')).toHaveTextContent("It didn't move: Not now");
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('leaves Enter in other fields alone, and Enter in the name from adding a line', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    const name = within(sheet).getByLabelText('Name');
    expect(fireEvent.keyDown(name, { key: 'a' })).toBe(true);
    expect(fireEvent.keyDown(name, { key: 'Enter' })).toBe(false);
  });

  it('keeps the cover picked for a game when the game picked again is the same one', async () => {
    const spy = stubGraphql({
      ...editStubs,
      ...preview(found({ bggId: 237182 })),
      BoxArtCovers: () => ({
        boxArtCovers: {
          outcome: 'found',
          covers: [{ imageId: 7, thumbnail: '/t/pic7.jpg', name: 'Edition', year: 2020, main: false }],
        },
      }),
    });
    const { sheet, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Change box art for Root' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition (2020)' }));
    const image = (await screen.findByRole('slider')).querySelector('img')!;
    Object.defineProperty(image, 'naturalWidth', { value: 600 });
    Object.defineProperty(image, 'naturalHeight', { value: 900 });
    fireEvent.load(image);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await pickGame(sheet, found());
    expect(sheet.querySelector('img')).toHaveAttribute('src', '/t/pic7.jpg');
    save(sheet);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(detailsOf(spy)).toMatchObject({ art: { imageId: 7 } });
  });

  it('deletes the game only after a warning that names it, then reloads, closes and hands focus to the list', async () => {
    const spy = stubGraphql({ ...stubs, RemoveGame: () => ({ removeGame: true }) });
    const { sheet, reload, onClose } = renderSheet();
    const removals = () => operations(spy).filter((o) => o.operationName === 'RemoveGame');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete game' }));
    const warning = screen.getByRole('alertdialog', { name: 'Delete Root?' });
    expect(warning).toHaveAccessibleDescription(/can't be undone/);
    fireEvent.click(within(warning).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(removals()).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();

    // Escape on the warning keeps the game and leaves the sheet, with its edits, open.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete game' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete game' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(removals()[0].variables).toEqual({ id: 'root' });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Wishlist' })).toHaveFocus());
  });

  it('holds the warning while a delete runs, and keeps the sheet with the reason when it is refused', async () => {
    let refuse!: (answer: unknown) => void;
    stubGraphql({ ...stubs, RemoveGame: () => new Promise((resolve) => (refuse = resolve)) });
    const { sheet, reload, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete game' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled());
    refuse(gqlError('owner sign-in required', 'FORBIDDEN', 403));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('owner sign-in required');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks the phone for its date picker when the Arrives row is tapped', () => {
    stubGraphql(stubs);
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { configurable: true, value: showPicker });
    try {
      const { sheet } = renderSheet();
      fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
      fireEvent.click(within(sheet).getByLabelText('Arrives'));
      expect(showPicker).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
    }
  });

  it('asks again every 10 seconds while a rulebook search runs, shows what it found, and then stops asking', async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      const spy = stubGraphql({
        ...stubs,
        FillInRun: () => {
          asked++;
          return {
            fillInRun: { available: true, state: asked === 1 ? 'RUNNING' : 'SUCCEEDED', url: null, jobs: [] },
          };
        },
      });
      const { sheet } = renderSheet();
      await vi.advanceTimersByTimeAsync(0);
      expect(within(sheet).getByText('Searching…')).toBeInTheDocument();
      expect(within(sheet).queryByText('Nothing found')).not.toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(9_999);
      expect(asked).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked).toBe(2);
      await vi.waitFor(() => expect(within(sheet).getByText('Nothing found')).toBeInTheDocument());
      expect(within(sheet).getByRole('button', { name: 'Find' })).toBeEnabled();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toBe(2);
      expect(operations(spy).filter((o) => o.operationName === 'FillInRun')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops asking when the sheet closes', async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      stubGraphql({
        ...stubs,
        FillInRun: () => {
          asked++;
          return { fillInRun: { available: true, state: 'RUNNING', url: null, jobs: [] } };
        },
      });
      renderSheet();
      await vi.advanceTimersByTimeAsync(0);
      cleanup();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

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
    fireEvent.click(within(sheet).getByRole('button', { name: /^BoardGameGeek/ }));
    const link = screen.getByRole('dialog', { name: 'BoardGameGeek' });
    fireEvent.submit(within(link).getByRole('searchbox').closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /^Use Root/ }));
  };
  const soon = (sheet: HTMLElement) => fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
  /** Saves, and waits for the move's refusal: `times` is how many moves have been tried. */
  const saveRefused = async (sheet: HTMLElement, spy: ReturnType<typeof stubGraphql>, times: number) => {
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent(spy, 'MoveGame')).toHaveLength(times));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled());
  };
  const step = (sheet: HTMLElement, chip: string, dialog: string, button: string) => {
    fireEvent.click(within(sheet).getByRole('button', { name: chip }));
    const open = screen.getByRole('dialog', { name: dialog });
    fireEvent.click(within(open).getByRole('button', { name: button }));
    fireEvent.click(within(open).getByRole('button', { name: `Close ${dialog}` }));
  };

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

describe('EditGameSheet, leaving with unsaved changes', () => {
  afterEach(() => vi.restoreAllMocks());

  const rename = (sheet: HTMLElement) =>
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Branch' } });
  const ways = {
    '✕': () => fireEvent.click(screen.getByRole('button', { name: 'Close Edit game' })),
    Escape: () => fireEvent.keyDown(window, { key: 'Escape' }),
    'a tap outside': () => fireEvent.click(document.querySelector('[role="dialog"]')!.previousElementSibling!),
  };

  it('closes unasked once they are saved, though the move was refused', async () => {
    stubGraphql({
      ...stubs,
      EditGame: () => ({ editGame: { id: 'root' } }),
      MoveGame: () => gqlError('Not now', 'CONFLICT', 409),
    });
    const { sheet, onClose } = renderSheet();
    rename(sheet);
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Coming soon' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await within(sheet).findByRole('alert');
    ways['✕']();
    expect(onClose).toHaveBeenCalled();
  });

  it.each(Object.entries(ways))('asks before %s drops them, and keeps them on Cancel', (_, away) => {
    stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    rename(sheet);
    away();
    expect(onClose).not.toHaveBeenCalled();
    const ask = screen.getByRole('alertdialog', { name: 'Discard your edits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog', { name: 'Discard your edits?' })).not.toBeInTheDocument();
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Branch');
  });

  it('closes on Discard edits', () => {
    stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    rename(sheet);
    ways['✕']();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks after a move is picked, and not once it is picked back', () => {
    stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Collection' }));
    ways['✕']();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Wishlist' }));
    ways['✕']();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
