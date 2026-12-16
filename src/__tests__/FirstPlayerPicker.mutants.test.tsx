import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FirstPlayerPicker from '../components/FirstPlayerPicker';
import { stubMatchMedia } from './helpers/stubMatchMedia';

vi.mock('../client/tableSound', () => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  playPop: vi.fn(),
  playEnd: vi.fn(),
  unlockSound: vi.fn(() => true),
}));

const save = (value: unknown) => localStorage.setItem('first-player', JSON.stringify(value));
const saved = () => JSON.parse(localStorage.getItem('first-player')!) as { names: unknown[]; teamNames: unknown[] };
const base = { way: 'wheel', team: false, players: 4, teams: 2 };
const menu = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const input = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(input(name), { target: { value } });

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia((q) => q.includes('reduced-motion'));
});
afterEach(() => vi.unstubAllGlobals());

describe('FirstPlayerPicker names', () => {
  it('starts with every seat blank and standing for itself', () => {
    render(<FirstPlayerPicker />);
    menu(/players. Change/);
    for (let i = 1; i <= 4; i++) {
      expect(input(`Player ${i} name`).value).toBe('');
      expect(input(`Player ${i} name`).placeholder).toBe(`Player ${i}`);
    }
  });

  it('starts with every team blank and standing for its letter', () => {
    save({ ...base, team: true });
    render(<FirstPlayerPicker />);
    menu(/2 teams. Change/);
    expect(input('Team A name').value).toBe('');
    expect(input('Team A name').placeholder).toBe('Team A');
    expect(input('Team B name').placeholder).toBe('Team B');
    expect(screen.queryByLabelText('Player 1 name')).not.toBeInTheDocument();
  });

  it('reads saved names, cutting long ones and blanking what is not a name', () => {
    save({ ...base, names: [5, 'x'.repeat(30), 'Ann'], teamNames: ['y'.repeat(30), null, 'Red'] });
    render(<FirstPlayerPicker />);
    menu(/4 players. Change/);
    expect(input('Player 1 name').value).toBe('');
    expect(input('Player 2 name').value).toBe('x'.repeat(24));
    expect(input('Player 3 name').value).toBe('Ann');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Who: Individual/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    menu(/2 teams. Change/);
    expect(input('Team A name').value).toBe('y'.repeat(24));
    expect(input('Team B name').value).toBe('');
  });

  it('reads names that are not a list as none', () => {
    save({ ...base, names: 'Ann', teamNames: { 0: 'Red' } });
    render(<FirstPlayerPicker />);
    menu(/players. Change/);
    expect(input('Player 1 name').value).toBe('');
  });

  it('keeps what is typed, seat by seat, padding the seats before it with blanks', () => {
    save(base);
    render(<FirstPlayerPicker />);
    menu(/4 players. Change/);
    type('Player 3 name', 'Cy');
    expect(saved().names).toEqual(['', '', 'Cy']);
    type('Player 1 name', 'Al');
    expect(saved().names).toEqual(['Al', '', 'Cy']);
    expect(input('Player 3 name').value).toBe('Cy');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Who: Individual/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Team' }));
    menu(/2 teams. Change/);
    type('Team B name', 'Blue');
    expect(saved().teamNames).toEqual(['', 'Blue']);
    expect(input('Team B name').value).toBe('Blue');
    expect(input('Team A name').value).toBe('');
  });
});
