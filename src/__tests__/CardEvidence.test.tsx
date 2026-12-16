import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Quote } from '../components/CardEvidence';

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
