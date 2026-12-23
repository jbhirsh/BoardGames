import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoreboardPad from '../components/ScoreboardPad';
import TeamPad from '../components/TeamPad';
import { createMemoryStorage } from '../client/safeStorage';
import { StorageContext } from '../context/storageContextValue';
import { TEAM_GAMES } from './helpers/padRules';
import type { PlayableCalculator } from '../data/gameCards';

// Where a score pad keeps its game (StorageContext): localStorage, or the memory a preview hands down.

const sounds = vi.hoisted(() => ({ playEnd: vi.fn(), playFanfare: vi.fn(), unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', () => sounds);

const BOARD = {
  type: 'scoreboard',
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 4, quote: 'q' }],
} as PlayableCalculator as Extract<PlayableCalculator, { type: 'scoreboard' }>;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => cleanup());

const rulesOfTaboo = () => TEAM_GAMES.taboo;

describe('StorageContext', () => {
  it('is localStorage for a pad with nothing above it', () => {
    localStorage.setItem(
      'gameroom:score:card:azul',
      JSON.stringify({ names: ['Ava', 'Ben'], rounds: [], started: false }),
    );
    render(
      <MemoryRouter>
        <ScoreboardPad slug="azul" rules={BOARD} seats={{ min: 2, max: 4 }} ruleLines={() => []} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Ava');
  });

  it('is the storage handed down, read and written by a pad', () => {
    const memory = createMemoryStorage();
    memory.set('gameroom:score:card:azul', JSON.stringify({ names: ['Zed', 'Yu'], rounds: [], started: false }));
    render(
      <StorageContext.Provider value={memory}>
        <MemoryRouter>
          <ScoreboardPad slug="azul" rules={BOARD} seats={{ min: 2, max: 4 }} ruleLines={() => []} />
        </MemoryRouter>
      </StorageContext.Provider>,
    );
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Zed');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(JSON.parse(memory.get('gameroom:score:card:azul')!)).toMatchObject({ started: true });
    expect(localStorage.length).toBe(0);
  });

  it('keeps a team pad’s game and timer in the memory handed down, with no sound in a preview', () => {
    const memory = createMemoryStorage();
    render(
      <StorageContext.Provider value={memory}>
        <MemoryRouter>
          <TeamPad game="preview" preview rules={{ ...rulesOfTaboo(), seconds: 30 }} />
        </MemoryRouter>
      </StorageContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(screen.getByRole('button', { name: /^Start the timer/ }));
    fireEvent.click(screen.getByRole('button', { name: /^End turn/ }));
    expect((JSON.parse(memory.get('gameroom:score:preview')!) as { log: unknown[] }).log).toHaveLength(1);
    expect(memory.get('gameroom:timer:preview')).not.toBeNull();
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('still unlocks the sound on a team pad that is not a preview', () => {
    render(
      <MemoryRouter>
        <TeamPad game="taboo" rules={TEAM_GAMES.taboo} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(screen.getByRole('button', { name: /^End turn/ }));
    expect(sounds.unlockSound).toHaveBeenCalled();
    expect(localStorage.getItem('gameroom:score:taboo')).not.toBeNull();
  });
});
