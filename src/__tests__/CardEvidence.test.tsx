import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Chip, Quote } from '../components/CardEvidence';

// A line's rulebook quote says "Direct quote" when it is the line's own sentence, whatever its case, marks or spacing.

afterEach(cleanup);

describe('Quote', () => {
  it('says "Direct quote" for the same words in another case, with other marks and spacing', () => {
    render(<Quote quote="Deal FIVE tiles!" line="deal  five “tiles”" />);
    expect(screen.getByText('Direct quote')).toBeInTheDocument();
  });

  it('prints the sentence when the line is a paraphrase', () => {
    render(<Quote quote="Deal five tiles" line="Deal four tiles" />);
    expect(screen.queryByText('Direct quote')).toBeNull();
    expect(screen.getByText('Deal five tiles').tagName).toBe('Q');
  });

  it('folds case by lower-casing: the Kelvin sign is a K, and a sharp s is not two s', () => {
    render(<Quote quote={'\u212Aings'} line="kings" />);
    expect(screen.getByText('Direct quote')).toBeInTheDocument();
    cleanup();
    render(<Quote quote="Straße" line="Strasse" />);
    expect(screen.queryByText('Direct quote')).toBeNull();
  });
});

describe('Chip', () => {
  it('names one page, or both of a quote a page break cuts', () => {
    const { container } = render(
      <>
        <Chip page={9} />
        <Chip page={9} endPage={10} />
      </>,
    );
    expect(container).toHaveTextContent('p.9pp. 9–10');
  });
});
