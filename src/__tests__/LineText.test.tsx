import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hasColumns } from '../utils/howtoLayout';
import LineText from '../components/LineText';

const TABLE = '| Age | Points |\n| I | 1 |';

describe('a rule card line', () => {
  it('names its table from the sentence above it, without the marks', () => {
    render(<LineText text={`**Military:** take a token.\n${TABLE}`} />);
    expect(screen.getByRole('table').getAttribute('aria-label')).toBe('Military: take a token.');
  });

  it('gives a table with no sentence above it no name', () => {
    render(<LineText text={TABLE} />);
    expect(screen.getByRole('table').hasAttribute('aria-label')).toBe(false);
  });

  it('draws bold words in the full text color, and in the line’s own once it is dimmed', () => {
    const { rerender } = render(<LineText text="**Deal** 5 cards." />);
    expect(screen.getByText('Deal')).toHaveClass('text-text');
    rerender(<LineText text="**Deal** 5 cards." dim />);
    expect(screen.getByText('Deal')).not.toHaveClass('text-text');
  });

  it('marks flagged words in plain text, and leaves a pick its link', () => {
    render(
      <LineText
        text="{pick: Choose a Hero}, then Choose a card."
        pick={(words) => <a href="/pick">{words}</a>}
        flags={['Choose']}
      />,
    );
    expect(screen.getByRole('link').textContent).toBe('Choose a Hero');
    expect(screen.getAllByText('Choose').map((el) => el.tagName)).toEqual(['MARK']);
  });
});

describe('hasColumns', () => {
  it('is true only for a label list or a table', () => {
    expect(hasColumns('After the vote:\n- One has most: They die')).toBe(true);
    expect(hasColumns('Guilds:\n| Guild | VP |\n| Spies | 1 |')).toBe(true);
    expect(hasColumns('One line.')).toBe(false);
    expect(hasColumns('Blight:\n- The card runs out.\n- The island has none.')).toBe(false);
  });
});
