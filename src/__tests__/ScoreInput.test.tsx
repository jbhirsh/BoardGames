import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ScoreInput from '../components/ScoreInput';

describe('a score pad’s number box', () => {
  const box = (props: { unit?: string; negative?: boolean } = {}) => {
    render(<ScoreInput id="a" label="Score" value="" onChange={vi.fn()} {...props} />);
    return screen.getByRole('spinbutton', { name: 'Score' });
  };

  it('opens the number pad, and takes nothing below zero', () => {
    expect(box()).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByRole('spinbutton')).toHaveAttribute('min', '0');
  });

  it('opens the keyboard with a minus where a score can be below zero', () => {
    const minus = box({ negative: true });
    expect(minus).not.toHaveAttribute('inputmode');
    expect(minus).not.toHaveAttribute('min');
  });

  it('is described by its unit, when it has one', () => {
    expect(box({ unit: 'points' })).toHaveAccessibleDescription('points');
  });

  it('has no description without one', () => {
    expect(box()).not.toHaveAttribute('aria-describedby');
  });
});
