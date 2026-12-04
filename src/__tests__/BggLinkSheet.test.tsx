import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

describe('BggLinkSheet', () => {
  it('starts from the game’s name with no Search button, and says nothing matched until it has', () => {
    stubGraphql({});
    const { field } = open();
    expect(field).toHaveValue('7 Wonders Duel');
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    expect(screen.getByText('No matches')).toBeInTheDocument();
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
      PreviewBggId: () => ({ previewBggId: { outcome: 'FOUND', details: match(9, 'Azul', 2017), matches: null } }),
    });
    const { search, onPick } = open();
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
    search('   ');
    expect(operations(spy)).toHaveLength(0);
    search('zzz');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('lists the one game a name answers with, and closes from the sheet’s Done', async () => {
    stubGraphql({
      PreviewGame: () => ({ previewGame: { outcome: 'FOUND', details: match(5, 'Root', 2018), matches: null } }),
    });
    const { search, onClose } = open();
    search('Root');
    expect(await screen.findByRole('button', { name: /^Use Root \(2018\)/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
});
