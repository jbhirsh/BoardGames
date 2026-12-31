import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ChipColumn from '../components/ChipColumn';

const chips = (n: number) => Array.from({ length: n }, (_, i) => <span key={i}>{`p.${i + 1}`}</span>);

describe('ChipColumn', () => {
  it('shows one chip alone', () => {
    render(<ChipColumn>{chips(1)}</ChipColumn>);
    expect(screen.getByText('p.1')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows three chips without folding any', () => {
    render(<ChipColumn>{chips(3)}</ChipColumn>);
    expect(screen.getAllByText(/^p\./)).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('folds all but the first two behind +N, and opens and closes them', () => {
    render(<ChipColumn>{chips(5)}</ChipColumn>);
    expect(screen.getAllByText(/^p\./)).toHaveLength(2);
    const more = screen.getByRole('button', { name: '+3' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getAllByText(/^p\./)).toHaveLength(5);
    const fewer = screen.getByRole('button', { name: 'Fewer' });
    expect(fewer).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fewer);
    expect(screen.getAllByText(/^p\./)).toHaveLength(2);
  });

  it('lays chips in a row on a wide screen, until opened', () => {
    const { container } = render(<ChipColumn>{chips(5)}</ChipColumn>);
    const box = container.firstElementChild;
    expect(box).toHaveClass('flex-col', 'sm:flex-row');
    expect(screen.getByRole('button')).toHaveClass('sm:h-11');
    fireEvent.click(screen.getByRole('button'));
    expect(box).not.toHaveClass('sm:flex-row');
    expect(screen.getByRole('button')).toHaveClass('sm:h-11');
  });

  it('keeps a row under the line short', () => {
    render(<ChipColumn row>{chips(5)}</ChipColumn>);
    expect(screen.getByRole('button')).not.toHaveClass('sm:h-11');
  });

  it('ignores a chip that rendered nothing', () => {
    render(
      <ChipColumn>
        {false}
        {chips(2)}
      </ChipColumn>,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
