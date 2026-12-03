import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import EditGameSheet from '../components/EditGameSheet';
import { GamesContext } from '../context/gamesContextValue';
import { fromGame, fromWishlist, minutesChip, minutesFrom, playersChip, type EditTarget } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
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
  dur: '60–90 min',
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

const stubs = {
  DraftWriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
  WriteUpDraft: () => ({ writeUpDraft: null }),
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
    expect(minutesFrom('1–8 hrs', 480)).toBe(480);
    expect(minutesFrom('2–4 hrs', 240)).toBe(240);
  });
});

describe('EditGameSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the game: its name as the title, a chip each for players and minutes, and where it lives', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('Root');
    expect(within(sheet).getByRole('button', { name: '2–4 players' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '60–90 min' })).toBeInTheDocument();
    expect(within(sheet).getByRole('radio', { name: 'Wishlist' })).toBeChecked();
    expect(within(sheet).getByRole('textbox', { name: 'Short description' })).toHaveValue('A woodland war.');
    // Matched to BoardGameGeek: the link icon says so.
    expect(within(sheet).getByRole('button', { name: /BoardGameGeek: matched/ })).toBeInTheDocument();
    // Arrives belongs to Coming soon alone.
    expect(within(sheet).queryByLabelText('Arrives')).not.toBeInTheDocument();
  });

  it('says a game is not matched yet when it has no BoardGameGeek entry', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined }));
    expect(within(sheet).getByRole('button', { name: 'BoardGameGeek: not matched yet' })).toBeInTheDocument();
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

    fireEvent.click(within(sheet).getByRole('button', { name: '60–90 min' }));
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
    expect(sent[0].variables).toMatchObject({
      id: 'root',
      game: 'Root',
      details: { min: 2, max: 4, mins: 90, from: 60, kw: ['strategy'], short: 'War in the woods.' },
    });
    expect(sent[1].variables).toEqual({ id: 'root', to: 'ARRIVING', group: undefined, arriving: '2026-12-24' });
    expect(reload).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Wishlist' })).toHaveFocus());
  });

  it('keeps the edit and says why when the move is refused', async () => {
    stubGraphql({
      ...stubs,
      EditGame: () => ({ editGame: { id: 'root' } }),
      MoveGame: () => gqlError('Root needs its box art before it can move: edit it first', 'CONFLICT', 409),
    });
    const { sheet, onClose, reload } = renderSheet();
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
    expect(operations(spy).find((o) => o.operationName === 'EditGame')?.variables).not.toHaveProperty(
      'arriving',
      '2026-12-24',
    );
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

  it('drafts the long description only when Draft is tapped, and reviews it in the write-up sheet', async () => {
    const spy = stubGraphql({
      ...stubs,
      DraftWriteUp: () => ({
        draftWriteUp: {
          gameId: 'root',
          createdAt: 1,
          sections: [{ heading: 'The Idea', body: 'War.', unsourced: [] }],
        },
      }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    const { sheet } = renderSheet();
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'WriteUpDraft')).toBe(true));
    // Nothing was drafted by opening the sheet.
    expect(operations(spy).some((o) => o.operationName === 'DraftWriteUp')).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Draft' }));
    expect(await screen.findByRole('dialog', { name: 'Write-up: Root' })).toBeInTheDocument();
  });

  it('finds the rulebook only when Find is tapped, and says it is searching', async () => {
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
    await waitFor(() => expect(within(sheet).getByText('Searching…')).toBeInTheDocument());
  });

  it('shows a published rulebook as on the site, with nothing to find', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet({ ...fromWishlist(item), rules: 'https://x/rules/root.pdf', rulesBytes: 2097152 });
    expect(within(sheet).getByText(/On the site/)).toHaveTextContent('2.0 MB');
    expect(within(sheet).queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
  });

  it('closes on Cancel and on Escape, the topmost sheet first', () => {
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
    fireEvent.click(within(sheet).getByRole('button', { name: '60–90 min' }));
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
    expect(within(sheet).getByRole('button', { name: '60 min' })).toBeInTheDocument();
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
