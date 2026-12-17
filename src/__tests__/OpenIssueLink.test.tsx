import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router';
import { render, screen } from '@testing-library/react';
import OpenIssueLink from '../components/OpenIssueLink';
import CalculatorNote from '../components/CalculatorNote';

// The Open issue link (#517): GitHub's mark before the words and the out arrow after them, wherever it shows.

const marks = (link: HTMLElement) => [...link.querySelectorAll('svg')];

describe('OpenIssueLink', () => {
  it('has the GitHub mark, the words and the out arrow, and opens the page in a new tab', () => {
    render(<OpenIssueLink href="https://github.com/x/y/issues/new?title=a" />);
    const link = screen.getByRole('link', { name: 'Open issue' });
    expect(link).toHaveAttribute('href', 'https://github.com/x/y/issues/new?title=a');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(marks(link)).toHaveLength(2);
    expect(link.firstElementChild).toBe(marks(link)[0]);
    expect(link.lastElementChild?.firstElementChild).toBe(marks(link)[1]);
    expect(link.lastElementChild).toHaveClass('mr-[-3.25px]');
    expect(marks(link)[0]).toHaveAttribute('viewBox', '0 0 16 16');
  });

  it('is the two icons alone when it has no words, and takes its own name', () => {
    render(<OpenIssueLink href="https://github.com/x/y/issues/new" label={null} aria-label="Open in GitHub: Idea" />);
    const link = screen.getByRole('link', { name: 'Open in GitHub: Idea' });
    expect(link.textContent).toBe('');
    expect(marks(link)).toHaveLength(2);
  });

  it('is as wide as its words and icons make it, not the rows’ fixed pill width', () => {
    render(<OpenIssueLink href="https://github.com/x/y/issues/new" />);
    const link = screen.getByRole('link', { name: 'Open issue' });
    expect(link).toHaveClass('h-8', 'px-3');
    expect(link).not.toHaveClass('w-30');
  });
});

describe('CalculatorNote', () => {
  const note = (calculator: Parameters<typeof CalculatorNote>[0]['calculator']) =>
    render(
      <MemoryRouter>
        <CalculatorNote game="Azul" calculator={calculator} ruleLines={[]} />
      </MemoryRouter>,
    );

  it('shows the icons on the link a custom calculator offers', () => {
    note({
      type: 'needs-custom',
      reason: 'Scores multiply per color.',
      sources: [{ book: 1, page: 3, quote: 'q' }],
    });
    const link = screen.getByRole('link', { name: 'Open issue' });
    expect(marks(link)).toHaveLength(2);
    expect(link.getAttribute('href')).toContain('Scores+multiply+per+color');
    expect(link).toHaveClass('self-end');
  });

  it('has no link when the game simply has no calculator', () => {
    note({ type: 'none', why: 'A co-op.', sources: [] });
    expect(screen.getByText('A co-op.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
