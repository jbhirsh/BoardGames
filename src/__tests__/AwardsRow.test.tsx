import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import EditGameSheet from '../components/EditGameSheet';
import { GamesContext } from '../context/gamesContextValue';
import type { WishlistItem } from '../data/types';
import { fromWishlist } from '../utils/editTarget';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The edit sheet's Awards row and sheet: listing honours, editing own, ticking Generate's
// candidates, saving only changes.

const item: WishlistItem = {
  id: 'catan',
  name: 'Catan',
  desc: 'Trade.',
  blurb: 'Trade.',
  short: 'Trade and build.',
  yt: '',
  players: '3–4',
  min: 3,
  max: 4,
  dur: '60 min',
  mins: 60,
  kw: ['strategy'],
  type: 'strategy',
  awards: [
    { name: 'Spiel des Jahres', year: 1995, result: 'Winner' },
    { name: 'Origins Awards', year: 1996, result: 'Nominee' },
    { name: 'Games Magazine Hall of Fame', year: 2006, result: 'Winner', own: true },
  ],
  source: 'owner',
  bgg: 13,
  detail: [],
};

const stubs = {
  DraftWriteUpDraft: () => ({ writeUpDraft: null }),
  FillInRun: () => ({ fillInRun: { available: true, state: 'NONE', url: null, jobs: [] } }),
  WriteUpDraft: () => ({ writeUpDraft: null }),
  GameCards: () => ({ gameCards: [] }),
  EditGame: () => ({ editGame: { id: 'catan' } }),
};

function renderSheet(target = fromWishlist(item)) {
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
          reload: vi.fn(),
        }}
      >
        <EditGameSheet target={target} onClose={onClose} />
      </GamesContext.Provider>
    </section>,
  );
  return { onClose, sheet: screen.getByRole('dialog', { name: 'Edit Catan' }) };
}

const awardsSheet = () => screen.getByRole('dialog', { name: 'Awards for Catan' });
const edits = (spy: ReturnType<typeof stubGraphql>) => operations(spy).filter((o) => o.operationName === 'EditGame');

afterEach(cleanup);

describe('the Awards row', () => {
  it('counts wins and nominations across both lists, and opens the sheet that lists every one', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    expect(within(sheet).getByText('2 wins · 1 nomination')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /Open the awards for Catan/ }));
    const dialog = awardsSheet();
    const yours = within(within(dialog).getByRole('region', { name: 'Yours' }));
    expect(yours.getByText('Games Magazine Hall of Fame')).toBeInTheDocument();
    const theirs = within(within(dialog).getByRole('region', { name: 'From BoardGameGeek' }));
    expect(theirs.getByText('Spiel des Jahres')).toBeInTheDocument();
    // A nomination says how it placed; a win says nothing more.
    expect(theirs.getByText('Nominee')).toBeInTheDocument();
    expect(theirs.queryByRole('button')).not.toBeInTheDocument();
  });

  it('saves a removal and an added nomination only when Save is tapped, sending the whole own list', async () => {
    const spy = stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /Open the awards for Catan/ }));
    const dialog = awardsSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove Games Magazine Hall of Fame 2006' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add award' }));
    const add = screen.getByRole('dialog', { name: 'Add award' });
    fireEvent.change(within(add).getByLabelText('Award'), { target: { value: 'Golden Geek' } });
    fireEvent.change(within(add).getByLabelText('Year'), { target: { value: '19x96' } });
    fireEvent.click(within(add).getByRole('radio', { name: 'Nominee' }));
    fireEvent.click(within(add).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Golden Geek')).toBeInTheDocument();
    expect(edits(spy)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(edits(spy)[0].variables).toMatchObject({ awards: [{ name: 'Golden Geek', year: 1996, result: 'Nominee' }] });
  });

  it('sends no awards when none changed', async () => {
    const spy = stubGraphql(stubs);
    const { sheet, onClose } = renderSheet();
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Name' }), { target: { value: 'Catan Again' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(edits(spy)[0].variables).not.toHaveProperty('awards', expect.anything());
  });

  it('refuses an empty name, a bad year and an award BoardGameGeek already lists, in words', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /Open the awards for Catan/ }));
    fireEvent.click(within(awardsSheet()).getByRole('button', { name: 'Add award' }));
    const add = screen.getByRole('dialog', { name: 'Add award' });
    fireEvent.click(within(add).getByRole('button', { name: 'Add' }));
    expect(within(add).getByText('Give the award a name')).toBeInTheDocument();
    fireEvent.change(within(add).getByLabelText('Award'), { target: { value: 'Spiel des Jahres' } });
    fireEvent.change(within(add).getByLabelText('Year'), { target: { value: '1800' } });
    fireEvent.keyDown(within(add).getByLabelText('Year'), { key: 'Enter' });
    expect(within(add).getByText(/The year is between 1900 and/)).toBeInTheDocument();
    fireEvent.change(within(add).getByLabelText('Year'), { target: { value: '1995' } });
    fireEvent.click(within(add).getByRole('button', { name: 'Add' }));
    expect(within(add).getByText('That award and year is already listed')).toBeInTheDocument();
  });

  it('generates only on a tap, and shows what it found ticked in the same sheet, adding what stays ticked', async () => {
    const spy = stubGraphql({
      ...stubs,
      FindAwards: () => ({
        findAwards: {
          gameId: 'catan',
          awards: [
            { name: 'UK Games Expo', year: 2019, result: 'Finalist', source: 'ukgamesexpo.co.uk' },
            { name: 'Dice Tower', year: 2020, result: 'Winner', source: 'dicetower.com' },
          ],
        },
      }),
    });
    const { sheet } = renderSheet();
    expect(operations(spy).some((o) => o.operationName === 'FindAwards')).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Regenerate awards' }));
    const dialog = await screen.findByRole('dialog', { name: 'Awards for Catan' });
    const found = within(within(dialog).getByRole('region', { name: 'Found' }));
    expect(found.getByText('ukgamesexpo.co.uk')).toBeInTheDocument();
    fireEvent.click(found.getByRole('checkbox', { name: 'Add Dice Tower 2020' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 1' }));
    expect(within(dialog).queryByRole('region', { name: 'Found' })).not.toBeInTheDocument();
    expect(
      within(within(dialog).getByRole('region', { name: 'Yours' })).getByText('UK Games Expo'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('Dice Tower')).not.toBeInTheDocument();
  });

  it('says so when nothing new was found, and lets the owner turn the found ones down', async () => {
    let answer: unknown[] = [];
    stubGraphql({
      ...stubs,
      FindAwards: () => ({ findAwards: { gameId: 'catan', awards: answer } }),
    });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Regenerate awards' }));
    expect(await screen.findByText('Nothing new found')).toBeInTheDocument();
    fireEvent.click(within(awardsSheet()).getByRole('button', { name: 'Done' }));
    answer = [{ name: 'A', year: 2001, result: 'Nominee', source: 'a.example' }];
    fireEvent.click(within(sheet).getByRole('button', { name: 'Regenerate awards' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Not these' }));
    expect(screen.queryByRole('region', { name: 'Found' })).not.toBeInTheDocument();
  });

  it('shows a refused search as an error and leaves the list alone', async () => {
    stubGraphql({ ...stubs, FindAwards: () => gqlError('The Claude spend limit is reached', 'SPEND_LIMIT', 429) });
    const { sheet } = renderSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Regenerate awards' }));
    expect(await within(sheet).findByRole('alert')).toBeInTheDocument();
  });

  it('waits for a BoardGameGeek match: no Generate, no sheet', () => {
    stubGraphql(stubs);
    const { sheet } = renderSheet(fromWishlist({ ...item, bgg: undefined }));
    expect(within(sheet).getByText('Match on BoardGameGeek first')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Regenerate awards' })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: /Open the awards for Catan/ })).toBeDisabled();
  });
});
