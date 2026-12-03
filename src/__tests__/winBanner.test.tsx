import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ScoringRules from '../components/ScoringRules';
import WinBanner from '../components/WinBanner';
import { useCelebrateOnMount, useJustWon } from '../hooks/useWin';

const playFanfare = vi.hoisted(() => vi.fn());
vi.mock('../client/tableSound', () => ({ playFanfare }));

beforeEach(() => playFanfare.mockClear());

describe('WinBanner', () => {
  it('says the result and the detail beneath it, with confetti only when celebrating', () => {
    const { container, rerender } = render(<WinBanner headline="Ana wins." detail="6 tokens" />);
    expect(screen.getByRole('status')).toHaveTextContent('Ana wins.6 tokens');
    expect(container.querySelector('[aria-hidden]')).toBeNull();
    rerender(<WinBanner headline="Ana wins." detail="6 tokens" celebrate />);
    expect(container.querySelector('[aria-hidden]')).not.toBeNull();
  });

  it('leaves out the detail when there is none', () => {
    const { container } = render(<WinBanner headline="Tie for the win." />);
    expect(container.querySelector('span')).toBeNull();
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
    expect(screen.getByRole('link', { name: 'Rulebook, page 4' })).toHaveAttribute(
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
