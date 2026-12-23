import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RulebookChanges from '../components/RulebookChanges';

const CHANGES = [
  { says: 'Player aid', use: 'Building costs card' },
  { says: 'Card trays', use: 'Loose stacks' },
];

describe('RulebookChanges', () => {
  it('opens the two columns from its row', () => {
    render(<RulebookChanges changes={CHANGES} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Adjusted for our box' }));
    const sheet = screen.getByRole('dialog', { name: 'Our older box' });
    const rows = within(sheet)
      .getAllByRole('row')
      .map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ['Rulebook says', 'We use'],
      ['Player aid', '→Building costs card'],
      ['Card trays', '→Loose stacks'],
    ]);
  });

  it('closes its list again with the ✕', () => {
    render(<RulebookChanges changes={CHANGES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Adjusted for our box' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Our older box' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws the box and a chevron', () => {
    render(<RulebookChanges changes={CHANGES} />);
    expect(screen.getByRole('button').querySelectorAll('svg')).toHaveLength(2);
  });
});
