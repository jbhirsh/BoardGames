import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PlayersSetup from '../components/PlayersSetup';
import type { RuleLine } from '../data/scoreCalculators';

// components/PlayersSetup.tsx: the setup screen the pads with nothing else to ask share.

const LINES: RuleLine[] = [{ text: 'Most points wins.', page: 2 }];

const show = (over: Partial<Parameters<typeof PlayersSetup>[0]> = {}) => {
  const spies = {
    setNames: vi.fn<(update: (names: string[]) => string[]) => void>(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onStart: vi.fn(),
  };
  const props = {
    names: ['Ann', 'Bo'],
    seats: { min: 2, max: 4 },
    ...spies,
    lines: LINES,
    slug: 'azul',
    ...over,
  };
  render(
    <MemoryRouter>
      <PlayersSetup {...props} />
    </MemoryRouter>,
  );
  return spies;
};
const rules = () => screen.queryByRole('region', { name: 'Scoring rules' });

describe('PlayersSetup', () => {
  it('has Start, and the game’s Scoring Rules closed under it', () => {
    const props = show();
    expect(rules()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(props.onStart).toHaveBeenCalledTimes(1);
  });

  it('leaves the card out with no rules, no game to name them for, or lines left out', () => {
    show({ lines: [] });
    expect(rules()).not.toBeInTheDocument();
  });

  it('leaves the card out for rules with no slug', () => {
    show({ slug: undefined });
    expect(rules()).not.toBeInTheDocument();
  });

  it('leaves the card out for a pad that keeps its own', () => {
    show({ lines: undefined });
    expect(rules()).not.toBeInTheDocument();
  });

  it('renames the one player typed in, and no other', () => {
    const props = show({ names: ['Ann', 'Bo', 'Cy'] });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Bob' } });
    const update = props.setNames.mock.calls[0]![0];
    expect(update(['Ann', 'Bo', 'Cy'])).toEqual(['Ann', 'Bob', 'Cy']);
  });

  it('offers a player to add while there is room, and one to take out while there are more than the fewest', () => {
    const props = show({ names: ['a', 'b', 'c'], seats: { min: 2, max: 4 } });
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Player 3' }));
    expect(props.onRemove).toHaveBeenCalledWith(2);
  });

  it('offers no player to add at the most, and none to take out at the fewest', () => {
    show({ names: ['a', 'b', 'c', 'd'], seats: { min: 2, max: 4 } });
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(4);
  });

  it('offers none to take out at the fewest', () => {
    show({ names: ['a', 'b'], seats: { min: 2, max: 4 } });
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeInTheDocument();
  });
});
