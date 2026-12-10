import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { useState } from 'react';
import TableTimer from '../components/TableTimer';

vi.mock('../client/tableSound', () => ({ playEnd: vi.fn(), unlockSound: vi.fn(() => true) }));

function Teams() {
  const [team, setTeam] = useState(1);
  return (
    <TableTimer
      seconds={60}
      storageKey="t"
      team={team}
      teams={3}
      onTeams={() => {}}
      onNextTeam={() => setTeam((t) => (t % 3) + 1)}
    />
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.clearAllMocks());

describe('TableTimer turn order, exactly', () => {
  it('moves to the next team from its sheet, and closes the sheet', () => {
    render(<Teams />);
    fireEvent.click(screen.getByRole('button', { name: /Team 1's turn/ }));
    const order = screen.getByRole('dialog', { name: 'Turn order' });
    fireEvent.click(within(order).getByRole('button', { name: 'Next team' }));
    expect(screen.queryByRole('dialog', { name: 'Turn order' })).toBeNull();
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });
});
