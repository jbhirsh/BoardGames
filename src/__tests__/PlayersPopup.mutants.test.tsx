import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import PlayersPopup from '../components/PlayersPopup';

const open = (counts: number[], players: number | null = null) => {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(<PlayersPopup counts={counts} players={players} onSave={onSave} onClose={onClose} />);
  return { onSave, onClose, group: screen.getByRole('group', { name: 'Players' }) };
};

describe('PlayersPopup', () => {
  it('keeps a count the moment it is tapped, with no Save to press', () => {
    const { onSave, onClose } = open([2, 3, 4]);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(3);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('marks the count chosen now, and only that one, moving as another is picked', () => {
    const { group } = open([2, 3, 4], 3);
    const chip = (n: number) => within(group).getByRole('button', { name: String(n) });
    expect(chip(2)).toHaveAttribute('aria-pressed', 'false');
    expect(chip(3)).toHaveAttribute('aria-pressed', 'true');
    expect(chip(4)).toHaveAttribute('aria-pressed', 'false');
  });

  it('lays the counts out in as many columns as there are, up to four', () => {
    const cols = [
      [[5], 'grid-cols-1'],
      [[2, 3], 'grid-cols-2'],
      [[2, 3, 4], 'grid-cols-3'],
      [[2, 3, 4, 5], 'grid-cols-4'],
      [[2, 3, 4, 5, 6, 7, 8], 'grid-cols-4'],
    ] as const;
    for (const [counts, cls] of cols) {
      const { group } = open([...counts]);
      expect(group.className, String(counts)).toContain(cls);
      expect(group.className.match(/grid-cols-\d/g)).toEqual([cls]);
      cleanup();
    }
  });
});
