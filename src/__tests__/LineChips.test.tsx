import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LineChips from '../components/LineChips';

const chips = (pages: number[]) => (
  <LineChips
    cites={pages.map((page) => ({ page }))}
    pdf="/rules/x.pdf"
    label="X rulebook"
    readerFailed={false}
    onOpen={vi.fn()}
  />
);

describe('LineChips', () => {
  it('draws nothing for a line with no cites', () => {
    const { container } = render(chips([]));
    expect(container).toBeEmptyDOMElement();
  });

  it('draws one chip for one cite', () => {
    render(chips([4]));
    expect(screen.getByRole('link', { name: /page|p\.4/ })).toHaveAttribute('href', '/rules/x.pdf#page=4');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('draws one chip for a page the line cites twice, which opens with both passages', () => {
    const onOpen = vi.fn();
    render(
      <LineChips
        cites={[
          { page: 4, quote: 'One.' },
          { page: 4, quote: 'Two.' },
        ]}
        pdf="/rules/x.pdf"
        label="X rulebook"
        readerFailed={false}
        onOpen={onOpen}
      />,
    );
    const chip = screen.getByRole('link');
    fireEvent.click(chip);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith({ page: 4, quote: 'One.', more: [{ quote: 'Two.' }] });
  });

  it('folds the chips past the second behind "+2"', () => {
    render(chips([1, 2, 3, 4]));
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '+2' })).toHaveAttribute('aria-expanded', 'false');
  });
});
