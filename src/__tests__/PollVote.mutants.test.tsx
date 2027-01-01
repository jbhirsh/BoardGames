import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, act } from '@testing-library/react';
import PollVote from '../components/PollVote';

afterEach(cleanup);

describe('PollVote', () => {
  it('names who voted on a press and hold, and keeps the phone’s own menu away', () => {
    render(<PollVote name="Catan" voters={['Ann', 'Bo']} ticked={false} onTick={vi.fn()} />);
    expect(screen.queryByRole('tooltip')).toBeNull();
    const span = screen.getByRole('button').parentElement as HTMLElement;
    expect(fireEvent.contextMenu(span)).toBe(false);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ann, Bo');
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-lint-input');
  });
});

describe('PollVote, reaching the voters without a mouse', () => {
  it('shows them after a press and hold on a touch screen, without also ticking', () => {
    vi.useFakeTimers();
    try {
      const onTick = vi.fn();
      render(<PollVote name="Catan" voters={['Ann', 'Bo']} ticked={false} onTick={onTick} />);
      const button = screen.getByRole('button');
      fireEvent.pointerDown(button, { pointerType: 'touch' });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByRole('tooltip')).toHaveTextContent('Ann, Bo');
      fireEvent.pointerUp(button, { pointerType: 'touch' });
      fireEvent.click(button);
      expect(onTick).not.toHaveBeenCalled();
      // The next tap ticks as usual.
      fireEvent.pointerDown(button, { pointerType: 'touch' });
      fireEvent.pointerUp(button, { pointerType: 'touch' });
      fireEvent.click(button);
      expect(onTick).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a short tap or a scroll pass without showing them', () => {
    vi.useFakeTimers();
    try {
      render(<PollVote name="Catan" voters={['Ann']} ticked={false} onTick={vi.fn()} />);
      const button = screen.getByRole('button');
      fireEvent.pointerDown(button, { pointerType: 'touch' });
      fireEvent.pointerCancel(button, { pointerType: 'touch' });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByRole('tooltip')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows them to the keyboard, and hides them on Escape or on leaving', () => {
    render(<PollVote name="Catan" voters={['Ann']} ticked={false} onTick={vi.fn()} />);
    const button = screen.getByRole('button');
    act(() => button.focus());
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.keyUp(button, { key: 'Tab' });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Ann');
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => button.blur());
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('tells a screen reader who voted, and says nothing when nobody has', () => {
    const { rerender } = render(<PollVote name="Catan" voters={['Ann', 'Bo']} ticked={false} onTick={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveAccessibleDescription('Voted by Ann, Bo');
    rerender(<PollVote name="Catan" voters={[]} ticked={false} onTick={vi.fn()} />);
    expect(screen.getByRole('button')).not.toHaveAccessibleDescription();
  });
});

describe('PollVote, what a press and hold leaves alone', () => {
  afterEach(() => vi.useRealTimers());

  const show = (voters = ['Ann']) => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const view = render(<PollVote name="Catan" voters={voters} ticked={false} onTick={onTick} />);
    return { ...view, onTick, button: screen.getByRole('button') };
  };
  const hold = (button: HTMLElement) => {
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
  };

  it('times no hold for a mouse, or where nobody voted', () => {
    const { button } = show();
    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    expect(vi.getTimerCount()).toBe(0);
    cleanup();
    const none = show([]);
    fireEvent.pointerDown(none.button, { pointerType: 'touch' });
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.contextMenu(none.button);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.queryByText(/Voted by/)).toBeNull();
    expect(none.button).not.toHaveAttribute('aria-describedby');
  });

  it('starts the wait afresh for a second press, after one lifted early', () => {
    const { button } = show();
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.pointerUp(button, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    hold(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('drops the timer when the tick goes away mid-hold', () => {
    const { button, unmount } = show();
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("swallows the hold's own click and only that one", () => {
    const { button, onTick } = show();
    hold(button);
    expect(fireEvent.click(button)).toBe(false);
    expect(fireEvent.click(button)).toBe(true);
    expect(onTick).toHaveBeenCalledOnce();
  });

  it("does not swallow the keyboard's click after a hold that sent none", () => {
    const { button, onTick } = show();
    hold(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.click(button);
    expect(onTick).toHaveBeenCalledOnce();
  });

  it('answers only Tab and Escape', () => {
    const { button } = show();
    fireEvent.keyUp(button, { key: 'Shift' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.keyUp(button, { key: 'Tab' });
    fireEvent.keyDown(button, { key: 'a' });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });
});

describe('PollVote, names beside the button on a phone', () => {
  it('writes the names by the tick, with no bubble, and neither a tick nor a name reaches the game around it', () => {
    const onTick = vi.fn();
    const onGame = vi.fn();
    render(
      <div role="presentation" onClick={onGame}>
        <PollVote name="Catan" voters={['Ann', 'Bo']} ticked={false} onTick={onTick} beside />
      </div>,
    );
    const tick = screen.getByRole('button', { name: /^Vote for Catan/ });
    fireEvent.contextMenu(tick);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole('button', { name: 'Voted by Ann, Bo' }));
    expect(onTick).toHaveBeenCalledOnce();
    expect(onGame).not.toHaveBeenCalled();
  });

  it.each([
    [false, [], 'flex flex-none'],
    [true, [], 'flex flex-1'],
    [true, ['Ann'], 'flex flex-none w-28'],
  ])('sizes the tick when the row is wide=%s with voters %j', (wide, voters, classes) => {
    render(<PollVote name="Catan" voters={voters} ticked={false} onTick={vi.fn()} wide={wide} beside />);
    const holder = screen.getByRole('button', { name: /^Vote for Catan/ }).parentElement as HTMLElement;
    expect(holder.className.trim()).toBe(classes);
    expect(screen.queryAllByRole('button')).toHaveLength(voters.length + 1);
  });
});
