import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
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
