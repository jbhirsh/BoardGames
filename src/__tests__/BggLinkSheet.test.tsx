import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import BggLinkSheet from '../components/BggLinkSheet';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The sheet behind the title's link icon (#456): one field for a name, a link
// or an id; Enter searches; a pick fills the form.

afterEach(() => vi.restoreAllMocks());

const match = (bggId: number, name: string, year: number, extra: Record<string, unknown> = {}) => ({
  bggId,
  name,
  year,
  min: 2,
  max: 2,
  mins: 45,
  desc: 'x',
  kw: [],
  img: null,
  weight: null,
  section: 'two-player',
  summary: 's',
  honours: [],
  ...extra,
});

function open(props: { current?: number } = {}) {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<BggLinkSheet name="7 Wonders Duel" onPick={onPick} onClose={onClose} {...props} />);
  const field = screen.getByRole('searchbox');
  const search = (text: string) => {
    fireEvent.change(field, { target: { value: text } });
    fireEvent.submit(field.closest('form')!);
  };
  return { onPick, onClose, field, search };
}

describe('BggLinkSheet submit', () => {
  it('keeps the page where it is when the search is sent', () => {
    stubGraphql({ PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: null } }) });
    const { field } = open();
    expect(fireEvent.submit(field.closest('form')!)).toBe(false);
  });
});

describe('BggLinkSheet', () => {
  it('searches a game named only in digits as a name, not as a BoardGameGeek id', async () => {
    const spy = stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details: match(7, '1830', 1986), matches: null } }),
    });
    const onPick = vi.fn();
    render(<BggLinkSheet name="1830" onPick={onPick} onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /^Use 1830/ })).toBeInTheDocument();
    expect(operations(spy).map((o) => o.operationName)).toEqual(['PreviewGame']);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('searches the game’s name as it opens, with no Search button, and highlights the current match', async () => {
    const spy = stubGraphql({
      PreviewGame: () => ({
        previewGame: {
          outcome: 'AMBIGUOUS',
          details: null,
          matches: [
            match(1, '7 Wonders Duel', 2015),
            match(2, '7 Wonders Duel', 2015),
            match(1, '7 Wonders Duel', 2015),
          ],
        },
      }),
    });
    const { field } = open({ current: 2 });
    expect(field).toHaveValue('7 Wonders Duel');
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    const rows = await screen.findAllByRole('button', { name: /^Use 7 Wonders Duel/ });
    // A game listed twice is one row.
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(rows.find((r) => r.getAttribute('aria-current') === 'true')).toHaveAccessibleName(/BGG 2Current match$/);
    expect(operations(spy).filter((o) => o.operationName === 'PreviewGame')).toHaveLength(1);
  });

  it('lists the games a name finds, newest first, with the current match ticked, and picks one', async () => {
    stubGraphql({
      PreviewGame: () => ({
        previewGame: {
          outcome: 'AMBIGUOUS',
          details: null,
          matches: [
            match(1, '7 Wonders Duel', 2015, { img: '/art/a.webp' }),
            match(2, '7 Wonders Duel: Pantheon', 2016, { min: 2, max: 4 }),
          ],
        },
      }),
    });
    const { search, onPick } = open({ current: 1 });
    search('7 wonders');
    const first = await screen.findByRole('button', { name: /^Use 7 Wonders Duel: Pantheon/ });
    expect(screen.queryByText('No matches')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Current match')).toBeInTheDocument();
    expect(screen.getByText('2016 · 2–4 players')).toBeInTheDocument();
    fireEvent.click(first);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ bggId: 2 }));
  });

  it('takes a link or an id by its number, and fills the form from the one game', async () => {
    const spy = stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }),
      PreviewBggId: () => ({ previewBggId: { outcome: 'FOUND', details: match(9, 'Azul', 2017), matches: null } }),
    });
    const { search, onPick } = open();
    // The search the sheet opens with settles first.
    await screen.findByRole('alert');
    search('https://boardgamegeek.com/boardgame/9/azul');
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ bggId: 9 })));
    expect(operations(spy).some((o) => o.operationName === 'PreviewBggId')).toBe(true);
    search('9');
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(2));
  });

  it('says so when an id or a link has no game, and when the search itself fails', async () => {
    stubGraphql({
      PreviewBggId: () => ({ previewBggId: { outcome: 'NO_MATCH', details: null, matches: null } }),
      PreviewGame: () => gqlError('BoardGameGeek is down', 'UPSTREAM', 502),
    });
    const { search } = open();
    search('999999999');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    search('Azul');
    expect(await screen.findByText('BoardGameGeek is down')).toBeInTheDocument();
  });

  it('says so when a name finds nothing, and does nothing for an empty field', async () => {
    const spy = stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }),
    });
    const { search } = open();
    await waitFor(() => expect(operations(spy)).toHaveLength(1));
    search('   ');
    expect(operations(spy)).toHaveLength(1);
    search('zzz');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('lists the one game a name answers with, and closes from the sheet’s Done', async () => {
    stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details: match(5, 'Root', 2018), matches: null } }),
    });
    const { search, onClose } = open();
    search('Root');
    expect(await screen.findByRole('button', { name: /^Use Root 2018/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('looks up only a whole number or a BoardGameGeek link by id, and anything else by name', async () => {
    const spy = stubGraphql({
      PreviewBggId: () => ({ previewBggId: { outcome: 'FOUND', details: match(9, 'Azul', 2017), matches: null } }),
      PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }),
    });
    const { search, onPick } = open();
    const asked = () => operations(spy).map((o) => o.operationName);
    search('abc12');
    await waitFor(() => expect(asked()).toEqual(['PreviewGame']));
    search('12abc');
    await waitFor(() => expect(asked()).toEqual(['PreviewGame', 'PreviewGame']));
    search('12');
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(asked()).toEqual(['PreviewGame', 'PreviewGame', 'PreviewBggId']);
    search('BoardGameGeek.com/boardgame/9');
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(2));
  });

  it('answers a submit once while a search is out, and clears the last error as the next starts', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    stubGraphql({
      PreviewGame: async () => {
        calls += 1;
        if (calls === 1) return gqlError('BoardGameGeek is down', 'UPSTREAM', 502);
        await gate;
        return { previewGame: { outcome: 'FOUND', details: match(5, 'Root', 2018), matches: null } };
      },
    });
    const { search } = open();
    search('Root');
    expect(await screen.findByText('BoardGameGeek is down')).toBeInTheDocument();
    search('Root');
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByText('BoardGameGeek is down')).not.toBeInTheDocument();
    search('Root');
    search('Root');
    expect(calls).toBe(2);
    release();
    expect(await screen.findByRole('button', { name: /^Use Root/ })).toBeInTheDocument();
    search('Root');
    await waitFor(() => expect(calls).toBe(3));
  });

  it('says an id lookup failed with the error it was refused with', async () => {
    stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }),
      PreviewBggId: () => gqlError('BoardGameGeek is down', 'UPSTREAM', 502),
    });
    const { search, onPick } = open();
    // The search the sheet opens with settles first.
    await screen.findByRole('alert');
    search('123');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('BoardGameGeek is down'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('lists newest first, undated last, and the lower BGG id first within a year', async () => {
    stubGraphql({
      PreviewGame: () => ({
        previewGame: {
          outcome: 'AMBIGUOUS',
          details: null,
          matches: [
            match(3, 'Three', 2010),
            match(5, 'Five', 0, { year: null }),
            match(2, 'Two', 2010),
            match(4, 'Four', 2020),
            match(6, 'Six', 0, { year: null }),
          ],
        },
      }),
    });
    const { search } = open();
    search('x');
    await screen.findByRole('list', { name: 'Games found' });
    const names = screen.getAllByRole('button', { name: /^Use / }).map((b) => b.textContent);
    expect(names).toEqual([
      'Use Four 2020 · 2 players BGG 4',
      'Use Two 2010 · 2 players BGG 2',
      'Use Three 2010 · 2 players BGG 3',
      'Use Five 2 players BGG 5',
      'Use Six 2 players BGG 6',
    ]);
  });

  it('words a row by its year and players, ticks only the current match, and shows no empty notice with one', async () => {
    stubGraphql({
      PreviewGame: () => ({
        previewGame: {
          outcome: 'AMBIGUOUS',
          details: null,
          matches: [match(1, 'One', 2015, { min: 3, max: 3 }), match(2, 'Two', 2016, { year: null, min: 2, max: 5 })],
        },
      }),
    });
    const { search } = open({ current: 2 });
    expect(screen.queryByText('No matches')).not.toBeInTheDocument();
    search('x');
    await screen.findByRole('list', { name: 'Games found' });
    expect(screen.getByText('2015 · 3 players')).toBeInTheDocument();
    expect(screen.getByText('2–5 players')).toBeInTheDocument();
    const ticks = screen.getAllByLabelText('Current match');
    expect(ticks).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Use Two/ })).toContainElement(ticks[0]);
  });

  it('shows no empty notice beside an error or once games are found', async () => {
    stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }),
    });
    const { search } = open();
    expect(screen.queryByText('No matches')).not.toBeInTheDocument();
    await screen.findByRole('alert');
    search('zzz');
    await screen.findByRole('alert');
    expect(screen.queryByText('No matches')).not.toBeInTheDocument();
  });

  it('orders three games by year whichever way the answer lists them', async () => {
    const names = async (years: number[]) => {
      stubGraphql({
        PreviewGame: () => ({
          previewGame: {
            outcome: 'AMBIGUOUS',
            details: null,
            matches: years.map((y) => match(y, `G${y}`, y)),
          },
        }),
      });
      const { search } = open();
      search('x');
      await screen.findByRole('list', { name: 'Games found' });
      const order = screen.getAllByRole('button', { name: /^Use / }).map((b) => b.textContent);
      cleanup();
      return order;
    };
    const newestFirst = [
      'Use G2020 2020 · 2 players BGG 2020',
      'Use G2015 2015 · 2 players BGG 2015',
      'Use G2010 2010 · 2 players BGG 2010',
    ];
    expect(await names([2010, 2015, 2020])).toEqual(newestFirst);
    expect(await names([2020, 2015, 2010])).toEqual(newestFirst);
    expect(await names([2015, 2010, 2020])).toEqual(newestFirst);
  });

  it('says nothing matched when the answer has neither a list nor a game', async () => {
    stubGraphql({ PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: null } }) });
    const { search } = open();
    search('zzz');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Games found' })).not.toBeInTheDocument();
  });
});
