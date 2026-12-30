import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useState } from 'react';
import PlayerNames from '../components/PlayerNames';
import PlayersSetup from '../components/PlayersSetup';
import { StorageContext } from '../context/storageContextValue';
import { PLAYERS_KEY, rememberedNames } from '../client/playerNames';
import { createMemoryStorage } from '../client/safeStorage';
import { useRememberedNames } from '../hooks/useRememberedNames';
import { renameSeat } from '../utils/renameSeat';

// components/RecentNames.tsx through PlayerNames and PlayersSetup: the names a
// phone remembers, in a list under the box that was tapped (#626).

const placeholder = (i: number) => `Player ${i + 1}`;
const store = (names: string[]) => localStorage.setItem(PLAYERS_KEY, JSON.stringify(names));

/** A pad's setup with its own names, as a pad holds them. */
function Setup({ start = ['Sam', 'Player 2'], remember = true }: { start?: string[]; remember?: boolean }) {
  const [names, setNames] = useState(start);
  return (
    <MemoryRouter>
      <PlayersSetup
        names={names}
        onRename={(i, name) => setNames(renameSeat(i, name))}
        seats={{ min: 2, max: 4 }}
        onAdd={() => setNames([...names, placeholder(names.length)])}
        onRemove={(i) => setNames(names.filter((_, j) => j !== i))}
        onStart={vi.fn()}
        remember={remember}
      />
    </MemoryRouter>
  );
}

const box = (n: number) => screen.getByLabelText(`Player ${n} name`);
const list = () => screen.queryByRole('group', { name: 'Recent players' });
const offered = () =>
  within(list()!)
    .getAllByRole('button')
    .map((b) => b.textContent)
    .filter((t) => t && t !== 'Clear all');

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('RecentNames', () => {
  it('opens under a tapped box with the names not already seated, newest first', () => {
    store(['Priya', 'Sam', 'Leo']);
    render(<Setup />);
    expect(list()).not.toBeInTheDocument();
    fireEvent.focus(box(2));
    expect(offered()).toEqual(['Priya', 'Leo']);
    expect(box(2)).toHaveAttribute('aria-controls', list()!.id);
    expect(within(list()!).getByRole('button', { name: 'Clear all' })).toBeInTheDocument();
  });

  it('puts a picked name in that box, over its default name, and closes', () => {
    store(['Priya', 'Leo']);
    render(<Setup />);
    fireEvent.focus(box(2));
    const priya = within(list()!).getByRole('button', { name: 'Priya' });
    // A press keeps the focus in the box, so a phone's tap lands before the box closes the list.
    expect(fireEvent.mouseDown(priya)).toBe(false);
    fireEvent.click(priya);
    expect(box(2)).toHaveValue('Priya');
    expect(list()).not.toBeInTheDocument();
  });

  it('narrows as you type, with no Clear all, and closes when nothing matches', () => {
    store(['Maya', 'Leo', 'Max']);
    render(<Setup />);
    fireEvent.focus(box(2));
    fireEvent.change(box(2), { target: { value: 'ma' } });
    expect(offered()).toEqual(['Maya', 'Max']);
    expect(within(list()!).queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
    fireEvent.change(box(2), { target: { value: 'Mz' } });
    expect(list()).not.toBeInTheDocument();
  });

  it('forgets one name at its ×, and all of them once Clear all is confirmed', () => {
    store(['Priya', 'Leo', 'Maya']);
    render(<Setup />);
    fireEvent.focus(box(2));
    fireEvent.click(screen.getByRole('button', { name: 'Forget Leo' }));
    expect(offered()).toEqual(['Priya', 'Maya']);
    expect(rememberedNames()).toEqual(['Priya', 'Maya']);
    fireEvent.click(within(list()!).getByRole('button', { name: 'Clear all' }));
    // It asks once.
    const sheet = screen.getByRole('dialog', { name: 'Clear all names?' });
    expect(rememberedNames()).toEqual(['Priya', 'Maya']);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear all' }));
    expect(rememberedNames()).toEqual([]);
    expect(localStorage.getItem(PLAYERS_KEY)).toBeNull();
  });

  it('moves through the names with the arrow keys, and Escape goes back to the box', () => {
    store(['Priya', 'Leo']);
    render(<Setup />);
    act(() => box(2).focus());
    fireEvent.keyDown(box(2), { key: 'ArrowDown' });
    expect(within(list()!).getByRole('button', { name: 'Priya' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(within(list()!).getByRole('button', { name: 'Leo' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(within(list()!).getByRole('button', { name: 'Clear all' })).toHaveFocus();
    // The foot is the end: no further.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(within(list()!).getByRole('button', { name: 'Clear all' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(box(2)).toHaveFocus();
    expect(list()).toBeInTheDocument();
    fireEvent.keyDown(box(2), { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(box(2)).toHaveFocus();
    expect(list()).not.toBeInTheDocument();
    fireEvent.click(box(2));
    fireEvent.keyDown(box(2), { key: 'Escape' });
    expect(list()).not.toBeInTheDocument();
  });

  it('closes when the focus leaves the box for somewhere else', async () => {
    store(['Priya']);
    render(<Setup start={['Player 1', 'Player 2']} />);
    act(() => box(2).focus());
    expect(list()).toBeInTheDocument();
    act(() => box(1).focus());
    await waitFor(() => expect(within(box(2).parentElement!).queryByRole('group')).not.toBeInTheDocument());
    // The box that took the focus keeps its own list open.
    expect(within(box(1).parentElement!).getByRole('group', { name: 'Recent players' })).toBeInTheDocument();
  });

  it('opens nothing with no names, or where the seats are teams', () => {
    render(<Setup />);
    fireEvent.focus(box(2));
    expect(list()).not.toBeInTheDocument();
    store(['Priya']);
    render(<PlayerNames names={['', '']} placeholder={placeholder} onRename={vi.fn()} />);
    fireEvent.focus(screen.getAllByRole('textbox', { name: 'Player 2 name' })[1]);
    expect(list()).not.toBeInTheDocument();
  });

  it('remembers the names at Start, without blanks or default names', () => {
    store(['Leo']);
    render(<Setup start={['Sam', 'Player 2', '', 'Priya']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(rememberedNames()).toEqual(['Sam', 'Priya', 'Leo']);
  });

  it("doesn't remember a team's names", () => {
    render(<Setup start={['Us', 'Them']} remember={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(rememberedNames()).toEqual([]);
  });

  it('offers the names in a preview but remembers and forgets nothing there', () => {
    store(['Priya']);
    render(
      <StorageContext.Provider value={createMemoryStorage()}>
        <Setup />
      </StorageContext.Provider>,
    );
    fireEvent.focus(box(2));
    expect(offered()).toEqual(['Priya']);
    expect(screen.queryByRole('button', { name: 'Forget Priya' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
    fireEvent.keyDown(within(list()!).getByRole('button', { name: 'Priya' }), { key: 'Delete' });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(rememberedNames()).toEqual(['Priya']);
  });

  it('works as today where storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    render(<Setup />);
    fireEvent.focus(box(2));
    expect(list()).not.toBeInTheDocument();
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Start' }))).not.toThrow();
    spy.mockRestore();
    set.mockRestore();
  });

  it('is a combobox only while there are names to offer, saying whether its list is open', () => {
    render(<Setup />);
    expect(screen.getByRole('textbox', { name: 'Player 2 name' })).toHaveAttribute('autocomplete', 'off');
    cleanup();
    store(['Priya']);
    render(<Setup />);
    const two = screen.getByRole('combobox', { name: 'Player 2 name' });
    expect(two).toHaveAttribute('aria-expanded', 'false');
    expect(two).toHaveAttribute('aria-autocomplete', 'list');
    expect(two).not.toHaveAttribute('aria-controls');
    fireEvent.focus(two);
    expect(two).toHaveAttribute('aria-expanded', 'true');
  });

  it('forgets the name with the focus on Delete, and moves to the next', () => {
    store(['Priya', 'Leo', 'Maya']);
    render(<Setup />);
    act(() => box(2).focus());
    fireEvent.keyDown(box(2), { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
    expect(rememberedNames()).toEqual(['Leo', 'Maya']);
    expect(within(list()!).getByRole('button', { name: 'Leo' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Backspace' });
    expect(within(list()!).getByRole('button', { name: 'Leo' })).toHaveFocus();
    // Clear all is not a name: Delete there does nothing.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
    expect(rememberedNames()).toEqual(['Leo']);
    fireEvent.keyDown(within(list()!).getByRole('button', { name: 'Leo' }), { key: 'Delete' });
    expect(rememberedNames()).toEqual([]);
    expect(box(2)).toHaveFocus();
  });

  it('keeps every name when Clear all is cancelled', () => {
    store(['Priya']);
    render(<Setup />);
    fireEvent.focus(box(2));
    fireEvent.click(within(list()!).getByRole('button', { name: 'Clear all' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(rememberedNames()).toEqual(['Priya']);
  });

  it('closes on a press outside, but not on one inside it', () => {
    store(['Priya']);
    render(<Setup />);
    fireEvent.focus(box(2));
    fireEvent.pointerDown(within(list()!).getByRole('button', { name: 'Priya' }));
    expect(list()).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(list()).not.toBeInTheDocument();
  });

  it('counts a seat moved up by a removal as holding its default name', () => {
    store(['Priya']);
    render(<Setup start={['Player 1', 'Player 2', 'Player 3']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Player 1' }));
    fireEvent.focus(box(1));
    expect(offered()).toEqual(['Priya']);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(rememberedNames()).toEqual(['Priya']);
  });

  it("follows another tab's change, and a clear of the whole storage", () => {
    function Count() {
      return <p>{useRememberedNames().names.join(',')}</p>;
    }
    render(<Count />);
    store(['Ann', 'Bo']);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: PLAYERS_KEY }));
    });
    expect(screen.getByText('Ann,Bo')).toBeInTheDocument();
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'gameroom:other' }));
    });
    expect(screen.getByText('Ann,Bo')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(screen.queryByText('Ann,Bo')).not.toBeInTheDocument();
  });

  it('never puts a name in an aria-label', () => {
    store(['Priya']);
    render(<Setup />);
    fireEvent.focus(box(2));
    expect(list()).toHaveTextContent('Priya');
    const labels = [...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')!);
    expect(labels.filter((label) => label.includes('Priya'))).toEqual([]);
  });
});
