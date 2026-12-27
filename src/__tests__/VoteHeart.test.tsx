import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import VoteHeart from '../components/VoteHeart';

const base = { itemName: 'Splendor', voteCount: 0, voted: false, onClick: () => {}, where: 'line' as const };

describe('VoteHeart', () => {
  it('is an empty heart with no count until there is a vote', () => {
    render(<VoteHeart {...base} />);
    const heart = screen.getByRole('button', { name: 'Vote for Splendor (0 votes)' });
    expect(heart).toHaveAttribute('aria-pressed', 'false');
    expect(heart.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^$/);
  });

  it('draws the count inside the button, capped at 99, and names it in full', () => {
    const { rerender } = render(<VoteHeart {...base} voteCount={1} />);
    expect(screen.getByRole('button', { name: 'Vote for Splendor (1 vote)' })).toHaveTextContent('1');
    rerender(<VoteHeart {...base} voteCount={12} />);
    expect(screen.getByRole('button', { name: 'Vote for Splendor (12 votes)' })).toHaveTextContent('12');
    rerender(<VoteHeart {...base} voteCount={150} />);
    expect(screen.getByRole('button', { name: 'Vote for Splendor (150 votes)' })).toHaveTextContent('99');
  });

  it('splits its name around the visible count for 1 to 99 votes, and names itself whole outside them', () => {
    const { rerender } = render(<VoteHeart {...base} voteCount={0} />);
    const parts = () => screen.getByRole('button').querySelectorAll('.sr-only').length;
    expect(parts()).toBe(1);
    for (const [count, expected] of [
      [1, 2],
      [99, 2],
      [100, 1],
    ] as const) {
      rerender(<VoteHeart {...base} voteCount={count} />);
      expect(parts()).toBe(expected);
    }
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

  it('leaves the count out of the name only while disabled with none to show', () => {
    const vote = (voteCount: number, disabled: boolean) => (
      <VoteHeart
        itemName="Azul"
        voteCount={voteCount}
        voted={false}
        disabled={disabled}
        onClick={() => {}}
        where="line"
      />
    );
    const { rerender, container } = render(vote(0, true));
    const name = () => container.querySelector('button')!.getAttribute('aria-label') ?? container.textContent;
    expect(name()).not.toContain('0');
    rerender(vote(0, false));
    expect(name()).toContain('0');
    rerender(vote(3, true));
    expect(name()).toContain('3');
    rerender(vote(150, true));
    expect(name()).toContain('150');
  });
});
