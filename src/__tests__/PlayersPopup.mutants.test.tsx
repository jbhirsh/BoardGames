import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import PlayersPopup, { PlayersChange } from '../components/PlayersPopup';

const open = (counts: number[], players: number | null = null) => {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(<PlayersPopup counts={counts} players={players} onSave={onSave} onClose={onClose} />);
  return { onSave, onClose, group: screen.getByRole('group', { name: 'Players' }) };
};

describe('PlayersPopup', () => {
  it('saves nothing until a count is chosen, then saves the one marked', () => {
    const { onSave } = open([2, 3, 4]);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith(3);
  });

  it('marks the count chosen now, and only that one, moving as another is picked', () => {
    const { group } = open([2, 3, 4], 3);
    const chip = (n: number) => within(group).getByRole('button', { name: String(n) });
    expect(chip(2)).toHaveAttribute('aria-pressed', 'false');
    expect(chip(3)).toHaveAttribute('aria-pressed', 'true');
    expect(chip(4)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    fireEvent.click(chip(4));
    expect(chip(3)).toHaveAttribute('aria-pressed', 'false');
    expect(chip(4)).toHaveAttribute('aria-pressed', 'true');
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

describe('PlayersChange', () => {
  afterEach(cleanup);
  it('names the count in the singular and the plural, or asks for one', () => {
    const onClick = vi.fn();
    const { rerender } = render(<PlayersChange players={null} onClick={onClick} />);
    expect(screen.getByRole('button', { name: 'Change: Choose players' })).toBeInTheDocument();
    rerender(<PlayersChange players={1} onClick={onClick} />);
    expect(screen.getByRole('button', { name: 'Change: 1 player' })).toBeInTheDocument();
    rerender(<PlayersChange players={4} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change: 4 players' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
