import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReadingLine from '../components/ReadingLine';
import { stubMatchMedia } from './helpers/stubMatchMedia';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the line saying what the chat reads', () => {
  it('spins as if loading, then says it has read, with a check', () => {
    const { container } = render(<ReadingLine scope="Reading Azul Rulebook…" />);
    expect(screen.getByText('Reading Azul Rulebook…')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveClass('animate-spin');
    act(() => {
      vi.advanceTimersByTime(1399);
    });
    expect(screen.getByText('Reading Azul Rulebook…')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('Read Azul Rulebook')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toHaveClass('animate-spin');
  });

  it('reads as done at once under reduced motion', () => {
    stubMatchMedia(true);
    render(<ReadingLine scope="Reading Azul Rulebook…" />);
    expect(screen.getByText('Read Azul Rulebook')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps the other books it names, and drops its timer when it goes', () => {
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    const { unmount } = render(<ReadingLine scope="Reading Game 2, plus Game 1…" />);
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(screen.getByText('Read Game 2, plus Game 1')).toBeInTheDocument();
    unmount();
    expect(clear).toHaveBeenCalled();
  });
});
