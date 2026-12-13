import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import VoteHeart, { VoteCount } from '../components/VoteHeart';

const base = { itemName: 'Splendor', voteCount: 0, voted: false, onClick: () => {}, where: 'line' as const };

describe('VoteHeart', () => {
  it('is an empty heart with no count until there is a vote', () => {
    render(<VoteHeart {...base} />);
    const heart = screen.getByRole('button', { name: 'Vote for Splendor (0 votes)' });
    expect(heart).toHaveAttribute('aria-pressed', 'false');
    expect(heart).toHaveTextContent(/^$/);
  });

  it('names the count, in the singular for one vote, and draws none inside the button', () => {
    const { rerender } = render(<VoteHeart {...base} voteCount={1} />);
    expect(screen.getByRole('button', { name: 'Vote for Splendor (1 vote)' })).toHaveTextContent(/^$/);
    rerender(<VoteHeart {...base} voteCount={12} />);
    expect(screen.getByRole('button', { name: 'Vote for Splendor (12 votes)' })).toHaveTextContent(/^$/);
  });

  it('shows the count among the facts only while there are votes', () => {
    const { container, rerender } = render(<VoteCount count={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<VoteCount count={12} />);
    expect(container).toHaveTextContent('12');
    expect(screen.getByText('votes')).toHaveClass('sr-only');
    rerender(<VoteCount count={1} />);
    expect(screen.getByText('vote')).toHaveClass('sr-only');
  });

  it('reads as voted once this viewer has voted', () => {
    render(<VoteHeart {...base} voted voteCount={3} />);
    expect(screen.getByRole('button', { name: 'Voted for Splendor (3 votes)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('calls onClick with the event, and not when disabled', () => {
    const onClick = vi.fn();
    const { rerender } = render(<VoteHeart {...base} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
    rerender(<VoteHeart {...base} onClick={onClick} disabled />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('backs the pill with the card surface only over box art', () => {
    const { rerender } = render(<VoteHeart {...base} where="art" />);
    expect(screen.getByRole('button')).toHaveClass('bg-surface/90');
    rerender(<VoteHeart {...base} where="line" />);
    expect(screen.getByRole('button')).not.toHaveClass('bg-surface/90');
  });
});
