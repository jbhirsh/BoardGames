import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TableTimer from '../components/TableTimer';

// Time's up takes the focus, which is how a screen reader hears it: the page behind goes inert.

vi.mock('../client/tableSound', () => ({ playEnd: vi.fn(), unlockSound: vi.fn() }));

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
let root: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
  root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
});
afterEach(() => {
  vi.useRealTimers();
  root.remove();
});

const run = () => {
  render(<TableTimer seconds={5} storageKey="t" />, { container: root });
  expect(root.inert).toBeFalsy();
  const start = screen.getByRole('button', { name: 'Start' });
  start.focus();
  fireEvent.click(start);
  advance(5_100);
  return screen.getByRole('alertdialog', { name: "Time's up" });
};

describe("Time's up", () => {
  it('takes the focus, and Tab stays inside it', () => {
    const dialog = run();
    expect(dialog).toHaveFocus();
    // Out of the Tab order: it is focused only as it opens.
    expect(dialog).toHaveAttribute('tabindex', '-1');
    const reset = within(dialog).getByRole('button', { name: 'Reset' });
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(reset).toHaveFocus();
  });

  it('gives the focus back to the timer’s button on Reset, once the page is usable again', () => {
    const dialog = run();
    const inertAtFocus: boolean[] = [];
    const main = screen.getByRole('button', { name: 'Start', hidden: true });
    expect(main).not.toHaveFocus();
    main.addEventListener('focus', () => inertAtFocus.push(root.inert));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus();
    expect(inertAtFocus).toEqual([false]);
  });

  it('goes to Start when the timer’s own Reset, which goes away, had the focus', () => {
    render(<TableTimer seconds={5} storageKey="t" />, { container: root });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    screen.getByRole('button', { name: 'Reset' }).focus();
    advance(5_100);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus();
  });

  it('holds the page’s scroll still while it shows', () => {
    const dialog = run();
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('gives the focus back without scrolling the page', () => {
    const dialog = run();
    const focus = vi.spyOn(screen.getByRole('button', { name: 'Start', hidden: true }), 'focus');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('gives the focus back to a sheet that was open when time ran out', () => {
    render(<TableTimer seconds={5} storageKey="t" />, { container: root });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(screen.getByRole('button', { name: /Turn length/ }));
    const close = screen.getByRole('button', { name: 'Close Timer settings' });
    close.focus();
    advance(5_100);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' }));
    expect(close).toHaveFocus();
  });

  it('closes on Escape, as Reset does', () => {
    run();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus();
  });

  it('gives the focus to the timer’s button when the page opened already over', () => {
    localStorage.setItem('t', JSON.stringify({ status: 'running', length: 5, endsAt: Date.now() - 1_000 }));
    render(<TableTimer seconds={5} storageKey="t" />, { container: root });
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveFocus();
  });
});
