import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import KingdomSheet from '../components/KingdomSheet';

const setup = (picked: string[], expansion = false) => {
  const onClose = vi.fn();
  render(<KingdomSheet picked={picked} expansion={expansion} onChange={() => {}} onClose={onClose} />);
  const dialog = screen.getByRole('dialog', { name: 'Kingdom cards' });
  return { dialog, onClose };
};

describe('the Kingdom cards pop-up', () => {
  it('counts the chosen cards beside the close button', () => {
    const { dialog } = setup(['Cellar', 'Village']);
    const count = within(dialog).getByRole('button', { name: /Show only chosen cards/ });
    expect(count).toHaveTextContent('2 of 10');
    expect(count).toHaveAttribute('aria-pressed', 'false');
  });

  it('lists the chosen cards alone on a tap, and every card again on the next', () => {
    const { dialog } = setup(['Cellar', 'Village']);
    fireEvent.click(within(dialog).getByRole('button', { name: /Show only chosen cards/ }));
    const back = within(dialog).getByRole('button', { name: /Show only chosen cards/ });
    expect(back).toHaveAttribute('aria-pressed', 'true');
    expect(within(within(dialog).getByRole('group', { name: 'Cards' })).getAllByRole('button')).toHaveLength(2);
    fireEvent.click(back);
    expect(within(within(dialog).getByRole('group', { name: 'Cards' })).getAllByRole('button').length).toBeGreaterThan(
      20,
    );
  });

  it('draws the filter icon, and says the count aloud', () => {
    const { dialog } = setup(['Cellar']);
    expect(
      within(dialog)
        .getByRole('button', { name: /Show only chosen cards/ })
        .querySelector('svg'),
    ).not.toBeNull();
    expect(within(dialog).getByRole('status')).toHaveTextContent('1 of 10 chosen');
  });

  it('closes on Done', () => {
    const { dialog, onClose } = setup([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
});
