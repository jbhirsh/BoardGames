import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import PlayerNames from '../components/PlayerNames';
import { PLAYERS_KEY, rememberedNames } from '../client/playerNames';
import { useRememberedNames } from '../hooks/useRememberedNames';
import { renameSeat } from '../utils/renameSeat';

// The finer points of components/PlayerNames.tsx and RecentNames.tsx (#626):
// which keys each takes and leaves, when the list closes, and what stays
// out of the Tab order.

const placeholder = (i: number) => `Player ${i + 1}`;
const store = (names: string[]) => localStorage.setItem(PLAYERS_KEY, JSON.stringify(names));

function Seats({ start = ['Sam', 'Player 2'], remember = true }: { start?: string[]; remember?: boolean }) {
  const [names, setNames] = useState(start);
  const remembered = useRememberedNames();
  return (
    <>
      <PlayerNames
        names={names}
        placeholder={placeholder}
        onRename={(i, name) => setNames(renameSeat(i, name))}
        remembered={remember ? remembered : undefined}
      />
      <button type="button">Elsewhere</button>
    </>
  );
}

const box = (n: number) => screen.getByLabelText(`Player ${n} name`);
const list = () => screen.queryByRole('group', { name: 'Recent players' });
const name = (text: string) => within(list()!).getByRole('button', { name: text });
/** Whether a key on the element was taken: fireEvent says false when its default was prevented. */
const takes = (el: Element, key: string) => !fireEvent.keyDown(el, { key });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('the name box with a list', () => {
  it('takes Escape and the down arrow only while its list is open', () => {
    store(['Priya']);
    render(<Seats />);
    expect(takes(box(2), 'Escape')).toBe(false);
    expect(takes(box(2), 'ArrowDown')).toBe(false);
    fireEvent.focus(box(2));
    expect(takes(box(2), 'Enter')).toBe(false);
    expect(box(2)).not.toHaveFocus();
    expect(takes(box(2), 'ArrowDown')).toBe(true);
    expect(name('Priya')).toHaveFocus();
    fireEvent.click(box(2));
    expect(takes(box(2), 'Escape')).toBe(true);
    expect(list()).not.toBeInTheDocument();
    // Typing opens it again.
    fireEvent.change(box(2), { target: { value: 'P' } });
    expect(list()).toBeInTheDocument();
  });

  it('takes no key where the seats are not remembered', () => {
    store(['Priya']);
    render(<Seats remember={false} />);
    fireEvent.focus(box(2));
    expect(takes(box(2), 'Escape')).toBe(false);
    expect(takes(box(2), 'ArrowDown')).toBe(false);
  });

  it('stays open while the focus moves into its list, and closes once it goes elsewhere', () => {
    store(['Priya', 'Leo']);
    render(<Seats />);
    act(() => box(2).focus());
    fireEvent.blur(box(2), { relatedTarget: name('Priya') });
    act(() => vi.runAllTimers());
    expect(list()).toBeInTheDocument();
    act(() => name('Leo').focus());
    act(() => vi.runAllTimers());
    expect(list()).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus());
    expect(list()).toBeInTheDocument();
    act(() => vi.runAllTimers());
    expect(list()).not.toBeInTheDocument();
  });

  it('closes only its own list when the focus goes to another box', () => {
    store(['Priya']);
    render(<Seats start={['Player 1', 'Player 2']} />);
    act(() => box(2).focus());
    act(() => box(1).focus());
    act(() => vi.runAllTimers());
    expect(within(box(1).parentElement!).getByRole('group')).toBeInTheDocument();
    expect(box(2)).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on a press anywhere outside, the page itself included, and stops listening once closed', () => {
    store(['Priya']);
    const removed = vi.spyOn(document, 'removeEventListener');
    render(<Seats />);
    fireEvent.focus(box(2));
    fireEvent.pointerDown(document);
    expect(list()).not.toBeInTheDocument();
    expect(removed.mock.calls.some(([type]) => type === 'pointerdown')).toBe(true);
    // A box that's open with nothing to offer has no list to look inside.
    store(['Sam']);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: PLAYERS_KEY })));
    fireEvent.focus(box(2));
    expect(() => fireEvent.pointerDown(document.body)).not.toThrow();
    removed.mockRestore();
  });

  it('closes on a pick, even with longer names still matching', () => {
    store(['Priya', 'Priyanka']);
    render(<Seats />);
    fireEvent.focus(box(2));
    fireEvent.click(name('Priya'));
    expect(box(2)).toHaveValue('Priya');
    expect(list()).not.toBeInTheDocument();
  });

  it('asks before Clear all with a red button', () => {
    store(['Priya']);
    render(<Seats />);
    fireEvent.focus(box(2));
    fireEvent.click(name('Clear all'));
    const yes = within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear all' });
    expect(yes.className).toMatch(/bg-danger-bg/);
  });
});

describe('the list', () => {
  it('keeps its names, × and Clear all out of the Tab order', () => {
    store(['Priya']);
    render(<Seats />);
    fireEvent.focus(box(2));
    for (const button of within(list()!).getAllByRole('button')) expect(button).toHaveAttribute('tabindex', '-1');
  });

  it('takes the arrows, Escape and Delete as its own, and nothing else', () => {
    store(['Priya', 'Leo', 'Maya']);
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    render(<Seats />);
    act(() => box(2).focus());
    fireEvent.keyDown(box(2), { key: 'ArrowDown' });
    expect(takes(name('Priya'), 'ArrowDown')).toBe(true);
    expect(name('Leo')).toHaveFocus();
    expect(takes(name('Leo'), 'ArrowDown')).toBe(true);
    expect(name('Maya')).toHaveFocus();
    expect(takes(name('Maya'), 'ArrowUp')).toBe(true);
    expect(name('Leo')).toHaveFocus();
    expect(takes(name('Leo'), 'ArrowUp')).toBe(true);
    expect(name('Priya')).toHaveFocus();
    // Any other key is the button's: no name is forgotten.
    expect(takes(name('Priya'), 'a')).toBe(false);
    expect(rememberedNames()).toEqual(['Priya', 'Leo', 'Maya']);
    expect(takes(name('Priya'), 'Delete')).toBe(true);
    expect(rememberedNames()).toEqual(['Leo', 'Maya']);
    outer.mockClear();
    expect(takes(name('Leo'), 'Escape')).toBe(true);
    // Escape closes the list, and goes no further: a menu around it stays open.
    expect(outer).not.toHaveBeenCalled();
    document.removeEventListener('keydown', outer);
  });

  it('stays ready under a box whose last name went, for names another tab adds', () => {
    store(['Priya']);
    render(<Seats />);
    act(() => box(2).focus());
    fireEvent.keyDown(box(2), { key: 'ArrowDown' });
    fireEvent.keyDown(name('Priya'), { key: 'Delete' });
    expect(list()).not.toBeInTheDocument();
    expect(box(2)).toHaveFocus();
    store(['Leo']);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: PLAYERS_KEY })));
    expect(name('Leo')).toBeInTheDocument();
  });
});
