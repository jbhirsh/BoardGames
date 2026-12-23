import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PlayersSetup from '../components/PlayersSetup';
import { renameSeat } from '../utils/renameSeat';
import type { RuleLine } from '../data/scoreCalculators';

// components/PlayersSetup.tsx: the setup step every score pad shares.

const LINES: RuleLine[] = [{ text: 'Most points wins.', page: 2 }];

const show = (over: Partial<Parameters<typeof PlayersSetup>[0]> = {}) => {
  const spies = {
    onRename: vi.fn<(index: number, name: string) => void>(),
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

  it('shows the card with no page chips for a game with no rulebook to link to', () => {
    show({ slug: undefined });
    expect(rules()).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('names the section, and puts a pad’s own controls above the names and above Start', () => {
    show({
      label: 'Partnerships',
      placeholder: (i) => `Team ${i + 1}`,
      nameLabel: (i) => `Partnership ${i + 1}`,
      before: <p>Above</p>,
      between: <p>Between</p>,
    });
    const section = screen.getByRole('region', { name: 'Partnerships' });
    expect(section).toHaveTextContent(/Above.*Between.*Start/);
    expect(screen.getByRole('textbox', { name: 'Partnership 1 name' })).toHaveAttribute('placeholder', 'Team 1');
  });

  it('points a rule’s page chip at the rulebook tab it comes from', () => {
    show({ part: 'europe' });
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    expect(screen.getByRole('link', { name: 'Rulebook, p.2' })).toHaveAttribute(
      'href',
      expect.stringContaining('europe'),
    );
  });

  it('leaves the card out for a pad that keeps its own', () => {
    show({ lines: undefined });
    expect(rules()).not.toBeInTheDocument();
  });

  it('renames the one player typed in, and no other', () => {
    const props = show({ names: ['Ann', 'Bo', 'Cy'] });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Bob' } });
    expect(props.onRename).toHaveBeenCalledTimes(1);
    expect(props.onRename).toHaveBeenCalledWith(1, 'Bob');
    expect(renameSeat(1, 'Bob')(['Ann', 'Bo', 'Cy'])).toEqual(['Ann', 'Bob', 'Cy']);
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

  it('offers no add or remove without seats', () => {
    show({ names: ['a', 'b', 'c'], seats: undefined });
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
  });

  it('renames that seat through setNames when there is no onRename', () => {
    const setNames = vi.fn<(update: (names: string[]) => string[]) => void>();
    show({ onRename: undefined, setNames });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Bob' } });
    expect(setNames).toHaveBeenCalledTimes(1);
    expect(setNames.mock.calls[0]![0](['Ann', 'Bo'])).toEqual(['Ann', 'Bob']);
  });

  it('leaves setNames alone when onRename is given', () => {
    const setNames = vi.fn();
    const props = show({ setNames });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Bob' } });
    expect(props.onRename).toHaveBeenCalledWith(1, 'Bob');
    expect(setNames).not.toHaveBeenCalled();
  });
});
