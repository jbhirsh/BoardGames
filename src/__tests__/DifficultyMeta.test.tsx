import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import DifficultyMeta from '../components/DifficultyMeta';

const item = { weight: 2.3 };

describe('DifficultyMeta bars', () => {
  it('keeps the words in a tooltip on a card, which a tap pins open and a tap elsewhere closes', () => {
    const { container } = render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty: Medium/ });
    expect(container.querySelector('.cursor-help')).toBeNull();
    expect(screen.getByText('Medium', { selector: '[aria-hidden="true"].pointer-events-none' })).toBeInTheDocument();
    expect(meter).not.toHaveAttribute('data-open');
    fireEvent.click(meter);
    expect(meter).toHaveAttribute('data-open');
    fireEvent.pointerDown(document.body);
    expect(meter).not.toHaveAttribute('data-open');
    fireEvent.keyDown(meter, { key: 'Enter' });
    expect(meter).toHaveAttribute('data-open');
  });

  it('shows the words while a mouse is over it, and not for a finger', () => {
    render(<DifficultyMeta item={item} bars />);
    const meter = screen.getByRole('button', { name: /Difficulty: Medium/ });
    fireEvent.pointerEnter(meter, { pointerType: 'touch' });
    expect(meter).not.toHaveAttribute('data-hover');
    fireEvent.pointerEnter(meter, { pointerType: 'mouse' });
    expect(meter).toHaveAttribute('data-hover');
    fireEvent.pointerLeave(meter, { pointerType: 'mouse' });
    expect(meter).not.toHaveAttribute('data-hover');
  });

  it('writes the level beside the bars, with no hover, where there is room', () => {
    const { container } = render(<DifficultyMeta item={item} bars labelled />);
    expect(container.querySelector('.cursor-help')).toBeNull();
    expect(screen.getByText('Medium')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Difficulty: Medium to learn')).toBeInTheDocument();
  });
});
