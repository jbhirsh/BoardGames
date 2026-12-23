import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PageChip from '../components/PageChip';

afterEach(cleanup);

const chip = (over: Partial<Parameters<typeof PageChip>[0]> = {}) =>
  render(<PageChip pdf="/x.pdf" label="Rulebook" page={3} readerFailed={false} onOpen={vi.fn()} {...over} />);

describe('PageChip', () => {
  it('is 44px tall alone and centered, 32px tall in a stack', () => {
    chip();
    expect(screen.getByRole('link')).toHaveClass('h-11', 'items-center');
    expect(screen.getByRole('link')).not.toHaveClass('max-sm:after:absolute');
    cleanup();
    chip({ stacked: true });
    expect(screen.getByRole('link')).toHaveClass('h-11', 'items-center');
  });

  it('sits at the top only when asked and alone', () => {
    chip({ top: true });
    expect(screen.getByRole('link')).toHaveClass('items-start');
    cleanup();
    chip({ top: true, stacked: true });
    expect(screen.getByRole('link')).toHaveClass('items-center');
    expect(screen.getByRole('link')).not.toHaveClass('items-start');
  });

  it('names both pages of a quote a page break cuts, says them in words and opens the first', () => {
    chip({ endPage: 4 });
    const link = screen.getByRole('link', { name: 'Rulebook, pages 3 to 4' });
    expect(link).toHaveAttribute('href', '/x.pdf#page=3');
    expect(screen.getByText('pp. 3–4')).toHaveAttribute('aria-hidden', 'true');
  });

  it('says both pages of one too once the reader has failed', () => {
    chip({ endPage: 4, readerFailed: true });
    expect(screen.getByRole('link', { name: 'Rulebook, pages 3 to 4: PDF ↗' })).toBeInTheDocument();
  });

  it('names the rulebook when the card draws more than one', () => {
    chip({ tag: 'Ext' });
    expect(screen.getByRole('link')).toHaveTextContent('Ext p.3');
  });
});
