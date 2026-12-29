import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import TablePad from '../components/TablePad';
import { ARKHAM } from '../data/pads';
import { cells, fill, heads, key, keys, press, ruleHeadings, square } from './helpers/scoreSheet';
import { buttonIn } from './helpers/buttons';

// The score sheet a whole table shares (Arkham Horror): one column, kept and cleared, and nobody ranked.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const TEAM = 'Team score';
const show = () =>
  render(
    <MemoryRouter>
      <TablePad spec={ARKHAM} storageKey="arkham" ruleLines={[{ text: 'Sum it.' }]} slug="arkham-horror-remastered" />
    </MemoryRouter>,
  );
const save = (text: string) => localStorage.setItem('arkham', text);
const newGame = () => fireEvent.click(buttonIn(document, 'New game'));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the table’s sheet', () => {
  it('adds up one column, with its Scoring Rules under it', () => {
    save(JSON.stringify({ survivors: '3', monsters: '7' }));
    show();
    expect(keys()).toBeNull();
    fill('Doom value', '14', TEAM);
    fill('Terror value', '2', TEAM);
    expect(heads()).toEqual(['Team score 17']);
    expect(cells('Terror value')).toEqual(['−2']);
    expect(cells('Surviving investigators')).toEqual(['3']);
    // A point for every three.
    expect(cells('Unspent monster trophies')).toEqual(['2']);
    expect(screen.getByLabelText('Scoring rules', { selector: 'section' })).toHaveTextContent('Sum it.');
  });

  it('heads each rule with the row it is about', () => {
    render(
      <MemoryRouter>
        <TablePad
          spec={ARKHAM}
          storageKey="arkham"
          ruleLines={[{ text: 'Sum it.' }, { text: 'Add 1 point for each unspent gate trophy.' }]}
          slug="arkham-horror-remastered"
        />
      </MemoryRouter>,
    );
    expect(ruleHeadings()).toEqual(['Unspent gate trophies', 'General rules']);
  });

  it('closes its keys at Done, ranking nobody', () => {
    show();
    fill('Elder Sign unique items used', '1', TEAM);
    fireEvent.click(key('Done'));
    expect(keys()).toBeNull();
    expect(screen.queryByRole('rowheader', { name: 'Place' })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is kept through a reload, only what was saved as text', () => {
    save(JSON.stringify({ survivors: 5, gates: '2' }));
    show();
    expect(heads()).toEqual(['Team score 2']);
    expect(localStorage.getItem('arkham')).toBe(JSON.stringify({ gates: '2' }));
    fill('Doom value', '9', TEAM);
    cleanup();
    show();
    expect(heads()).toEqual(['Team score 11']);
  });

  it.each(['{', 'null'])('starts empty from a save of %s', (text) => {
    save(text);
    show();
    expect(heads()).toEqual(['Team score 0']);
  });

  it('asks before clearing what is entered, and closes the keys', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show();
    fill('Doom value', '9', TEAM);
    newGame();
    expect(heads()).toEqual(['Team score 9']);
    confirm.mockReturnValue(true);
    newGame();
    expect(confirm).toHaveBeenLastCalledWith('Start a new game?');
    expect(heads()).toEqual(['Team score 0']);
    expect(keys()).toBeNull();
  });

  it('doesn’t ask with nothing entered', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    show();
    fireEvent.click(square('Doom value', TEAM));
    press('4', 'Delete');
    newGame();
    expect(confirm).not.toHaveBeenCalled();
    expect(localStorage.getItem('arkham')).toBe('{}');
  });
});
