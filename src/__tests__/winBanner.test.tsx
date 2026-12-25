import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ScoringRules from '../components/ScoringRules';
import WinBanner from '../components/WinBanner';
import { useCelebrateOnMount, useJustWon } from '../hooks/useWin';

const playFanfare = vi.hoisted(() => vi.fn());
const tapFanfare = vi.hoisted(() => vi.fn());
vi.mock('../client/tableSound', () => ({ playFanfare, tapFanfare }));

beforeEach(() => playFanfare.mockClear());

describe('WinBanner', () => {
  it('says the result and the detail beneath it, with confetti only when celebrating', () => {
    const { container, rerender } = render(<WinBanner headline="Ana wins." detail="6 tokens" />);
    expect(screen.getByRole('status')).toHaveTextContent('Ana wins.6 tokens');
    // The detail is its own smaller line, under the headline.
    expect(screen.getByText('6 tokens')).toHaveClass('block', 'text-text2');
    expect(container.querySelector('.animate-confetti')).toBeNull();
    rerender(<WinBanner headline="Ana wins." detail="6 tokens" celebrate />);
    expect(container.querySelector('.animate-confetti')).not.toBeNull();
  });

  it('leaves out the detail when there is none', () => {
    render(<WinBanner headline="Tie for the win." />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Tie for the win\.$/);
  });

  it('drops the crown again on a tap, with confetti behind the words and the fanfare', () => {
    const { container } = render(<WinBanner headline="Ana wins." />);
    const crown = () => container.querySelector('.animate-crown-drop');
    const first = crown();
    fireEvent.click(screen.getByRole('button', { name: 'Celebrate again' }));
    expect(crown()).not.toBe(first);
    expect(container.querySelector('.animate-confetti')!.closest('.-z-10')).not.toBeNull();
    expect(tapFanfare).toHaveBeenCalledTimes(1);
  });
});

describe('a silent WinBanner', () => {
  it('celebrates a tap with no sound', () => {
    tapFanfare.mockClear();
    const { container } = render(<WinBanner headline="Ana wins." silent />);
    fireEvent.click(screen.getByRole('button', { name: 'Celebrate again' }));
    expect(container.querySelector('.animate-confetti')).not.toBeNull();
    expect(tapFanfare).not.toHaveBeenCalled();
  });
});

describe('ScoringRules', () => {
  const renderRules = (slug?: string) =>
    render(
      <MemoryRouter>
        <ScoringRules slug={slug} lines={[{ text: 'One', page: 4 }, { text: 'Two' }]} />
      </MemoryRouter>,
    );

  it('links a line to its rulebook page, and gives a line with no page, or a pad with no rulebook, no chip', () => {
    const { unmount } = renderRules('taboo');
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Rulebook, p.4' })).toHaveAttribute(
      'href',
      expect.stringContaining('page=4'),
    );
    unmount();
    renderRules();
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('the win hooks', () => {
  it('celebrates only the moment a game turns over, not a game that opened over', () => {
    const { result, rerender } = renderHook(({ over }) => useJustWon(over), { initialProps: { over: false } });
    expect(result.current).toBe(false);
    rerender({ over: true });
    expect(result.current).toBe(true);
    expect(playFanfare).toHaveBeenCalledTimes(1);
    rerender({ over: false });
    expect(result.current).toBe(false);

    playFanfare.mockClear();
    const opened = renderHook(() => useJustWon(true));
    expect(opened.result.current).toBe(false);
    expect(playFanfare).not.toHaveBeenCalled();
  });

  it("plays the fanfare for a result the page opens on, only when there's a winner", () => {
    const won = renderHook(() => useCelebrateOnMount(true));
    expect(won.result.current).toBe(true);
    expect(playFanfare).toHaveBeenCalledTimes(1);
    playFanfare.mockClear();
    const none = renderHook(() => useCelebrateOnMount(false));
    expect(none.result.current).toBe(false);
    expect(playFanfare).not.toHaveBeenCalled();
  });
});
