import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import FirstPlayerPicker from '../components/FirstPlayerPicker';
import ScorePadFrame from '../components/ScorePadFrame';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { removeLast, removeButtons } from './helpers/removeLast';

// The picker's saved choices and its players menu (components/
// FirstPlayerPicker.tsx), and the title the score-pad frame gives a page.

vi.mock('../client/tableSound', () => ({
  playFanfare: vi.fn(),
  playTick: vi.fn(),
  playPop: vi.fn(),
  playEnd: vi.fn(),
  unlockSound: vi.fn(() => true),
}));

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const saved = () =>
  JSON.parse(localStorage.getItem('first-player')!) as { way: string; team: boolean; players: number; teams: number };
const save = (value: unknown) => localStorage.setItem('first-player', JSON.stringify(value));
const GOOD = { way: 'cards', team: true, players: 7, teams: 3 };

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia((q) => q.includes('reduced-motion') || q === '(pointer: coarse)');
});
afterEach(() => vi.unstubAllGlobals());

describe('saved choices', () => {
  it('opens as it was left', () => {
    save(GOOD);
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Way to pick: Cards' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 teams. Change' })).toBeInTheDocument();
  });

  it.each([
    ['not an object', 'cards'],
    ['nothing', null],
    ['a way that is not one', { ...GOOD, way: 'dice' }],
    ['no way', { ...GOOD, way: undefined }],
    ['a team flag that is not true or false', { ...GOOD, team: 'yes' }],
    ['players that are not a number', { ...GOOD, players: '7' }],
    ['teams that are not a number', { ...GOOD, teams: '3' }],
  ])('falls back to the wheel and 4 players for %s', (_, value) => {
    save(value);
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Way to pick: Wheel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4 players. Change' })).toBeInTheDocument();
  });

  it('keeps numbers in range and Fingers only where it fits', () => {
    save({ ...GOOD, way: 'fingers', players: 99, teams: 99 });
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Way to pick: Wheel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '6 teams. Change' })).toBeInTheDocument();
  });

  it('keeps Fingers for 5 players or fewer', () => {
    save({ ...GOOD, way: 'fingers', team: false, players: 5 });
    render(<FirstPlayerPicker />);
    expect(screen.getByRole('button', { name: 'Way to pick: Fingers' })).toBeInTheDocument();
  });
});

describe('the Who menu', () => {
  it('marks the chosen one and closes after a choice, in both directions', () => {
    render(<FirstPlayerPicker />);
    press(/Who: Individual/);
    expect(screen.getByRole('button', { name: 'Individual', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Team', pressed: false })).toBeInTheDocument();
    press('Team');
    expect(screen.queryByRole('button', { name: 'Individual' })).not.toBeInTheDocument();
    expect(saved().team).toBe(true);
    press(/Who: Team/);
    expect(screen.getByRole('button', { name: 'Team', pressed: true })).toBeInTheDocument();
    press('Individual');
    expect(screen.getByRole('button', { name: 'Who: Individual' })).toBeInTheDocument();
    expect(saved().team).toBe(false);
  });

  it('closes the way menu after a choice', () => {
    render(<FirstPlayerPicker />);
    press(/Way to pick/);
    press('Cards');
    expect(screen.queryByRole('button', { name: 'Hot potato' })).not.toBeInTheDocument();
  });
});

describe('the players menu', () => {
  const open = () => press(/players.*Change/);
  const players = () => saved().players;

  it('steps players down, stopping at 2', () => {
    save({ ...GOOD, players: 3, team: false });
    render(<FirstPlayerPicker />);
    open();
    removeLast();
    expect(players()).toBe(2);
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeEnabled();
  });

  it('steps players up, stopping at 20', () => {
    save({ ...GOOD, players: 18, team: false });
    render(<FirstPlayerPicker />);
    open();
    press('Add player');
    expect(players()).toBe(19);
    press('Add player');
    expect(players()).toBe(20);
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(removeButtons().at(-1)).toBeEnabled();
  });

  it('takes any player out with their name, keeping the others’ names in their seats', () => {
    save({ ...GOOD, team: false, players: 4, names: ['Ana', 'Ben', 'Cy', 'Di'] });
    render(<FirstPlayerPicker />);
    open();
    press('Remove Player 2');
    expect(saved()).toMatchObject({ players: 3, names: ['Ana', 'Cy', 'Di'] });
  });

  it('keeps Fingers when a player leaves a table of 5, and drops it to the wheel past 5', () => {
    save({ ...GOOD, way: 'fingers', team: false, players: 5 });
    render(<FirstPlayerPicker />);
    open();
    removeLast();
    expect(saved()).toMatchObject({ way: 'fingers', players: 4 });
    press('Add player');
    press('Add player');
    expect(saved()).toMatchObject({ way: 'wheel', players: 6 });
  });

  it('steps teams only in a team game, between 2 and 6', () => {
    render(<FirstPlayerPicker />);
    open();
    expect(screen.queryByText('Teams')).not.toBeInTheDocument();
    press('Add player');
    fireEvent.keyDown(document, { key: 'Escape' });
    press(/Who: Individual/);
    press('Team');
    press(/2 teams\. Change/);
    expect(screen.getByRole('button', { name: 'Fewer teams' })).toBeDisabled();
    const more = () => screen.getByRole('button', { name: 'More teams' });
    for (let i = 0; i < 4; i++) fireEvent.click(more());
    expect(saved().teams).toBe(6);
    expect(more()).toBeDisabled();
    press('Fewer teams');
    expect(saved().teams).toBe(5);
    expect(screen.getByRole('button', { name: 'Fewer teams' })).toBeEnabled();
    expect(more()).toBeEnabled();
    expect(screen.getByRole('button', { name: /5 teams\. Change/ })).toBeInTheDocument();
  });

  it('shows a person for individuals and two for teams on its button', () => {
    save({ ...GOOD, team: false });
    render(<FirstPlayerPicker />);
    expect(within(screen.getByRole('button', { name: /7 players\. Change/ })).getByText('7')).toBeInTheDocument();
  });
});

describe('the score-pad frame', () => {
  it('titles a score page "score" and a tool page by its own name, with the header lit', () => {
    const view = render(
      <ScorePadFrame name="Hearts">
        <p>pad</p>
      </ScorePadFrame>,
    );
    expect(document.title).toBe('Hearts score · The Game Room');
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toBeInTheDocument();
    expect(view.container.querySelector('.rules-box-art')).not.toBeNull();
    expect(view.container.querySelector('header')).not.toHaveAttribute('aria-busy');
    view.unmount();
    render(
      <ScorePadFrame name="Hearts" title="Table Timer">
        <p>pad</p>
      </ScorePadFrame>,
    );
    expect(document.title).toBe('Hearts table timer · The Game Room');
  });
});
