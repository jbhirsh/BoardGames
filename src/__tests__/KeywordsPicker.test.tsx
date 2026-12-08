import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import KeywordsPicker from '../components/KeywordsPicker';
import type { KeywordId } from '../data/types';

function renderPicker(keywords: KeywordId[]) {
  const onToggle = vi.fn();
  render(<KeywordsPicker value={new Set(keywords)} onToggle={onToggle} />);
  return { onToggle };
}

const row = () => screen.getByRole('button', { name: /^Keywords/ });

describe('KeywordsPicker', () => {
  it('shows its row with a pill for each keyword the game has, in the sheet order, and no sheet yet', () => {
    renderPicker(['party', 'strategy', 'word']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      within(row())
        .getAllByText(/./)
        .map((n) => n.textContent),
    ).toEqual(['Keywords', 'Strategy', 'Word', 'Party']);
  });

  it('shows no pill for a game with none', () => {
    renderPicker([]);
    expect(row()).toHaveTextContent(/^Keywords$/);
  });

  it('opens a sheet of every keyword in its groups, each tile pressed or not as the game has it, and toggles one', () => {
    const { onToggle } = renderPicker(['party']);
    fireEvent.click(row());
    const sheet = within(screen.getByRole('dialog', { name: 'Keywords' }));
    expect(sheet.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual([
      'How it plays',
      'Kind of game',
      'Good for',
    ]);
    expect(sheet.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['Party']);
    expect(sheet.getAllByRole('button', { pressed: false })).toHaveLength(19);
    fireEvent.click(sheet.getByRole('button', { name: 'Word' }));
    expect(onToggle).toHaveBeenCalledWith('word');
    fireEvent.click(sheet.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
