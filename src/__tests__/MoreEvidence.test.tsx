import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MoreEvidence } from '../components/CardEvidence';

// A line's second quote shows with its page; the others fold under "N more quotes" (#594).

afterEach(cleanup);

const quote = (page: number, text: string) => ({ page, quote: text });

describe('MoreEvidence', () => {
  it('draws nothing for a line with one source, or none', () => {
    const { container } = render(<MoreEvidence sources={[quote(3, 'Only one.')]} line="x" />);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    const none = render(<MoreEvidence sources={[]} line="x" />);
    expect(none.container).toBeEmptyDOMElement();
  });

  it('shows the second quote with its page and folds nothing for two', () => {
    render(<MoreEvidence sources={[quote(3, 'First.'), quote(5, 'Second one here.')]} line="Line" />);
    expect(screen.getByText('Second one here.')).toBeInTheDocument();
    expect(screen.getByText('p.5')).toBeInTheDocument();
    expect(screen.queryByText(/more quote/)).toBeNull();
  });

  it('folds the rest under a count, in the singular for one', () => {
    const { rerender } = render(
      <MoreEvidence sources={[quote(1, 'A.'), quote(2, 'B two.'), quote(3, 'C three.')]} line="Line" />,
    );
    expect(screen.getByText('1 more quote')).toBeInTheDocument();
    rerender(
      <MoreEvidence
        sources={[quote(1, 'A.'), quote(2, 'B two.'), quote(3, 'C three.'), quote(3, 'D four.'), quote(4, 'E five.')]}
        line="Line"
      />,
    );
    const summary = screen.getByText('3 more quotes');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText('D four.')).toBeInTheDocument();
  });

  it('says "Direct quote" for a quote that is the whole line', () => {
    render(<MoreEvidence sources={[quote(1, 'A.'), quote(2, 'Deal five tiles.')]} line="Deal five tiles." />);
    expect(screen.getByText('Direct quote')).toBeInTheDocument();
  });
});
