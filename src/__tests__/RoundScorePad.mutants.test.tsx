import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RoundScorePad from '../components/RoundScorePad';
import type { CardGameId } from '../data/scoreCalculators';
import { finishedNewGameClass, quietButtonClass } from '../components/scorePadClasses';

vi.mock('../client/tableSound', () => ({ playFanfare: vi.fn(), unlockSound: vi.fn(() => true), playEnd: vi.fn() }));

const KEY = (game: CardGameId) => `gameroom:score:${game}`;
const holes = (lines: number[][]) => lines.map((scores) => ({ game: 'golf', scores }));
const NINE = (a: number, b: number) => holes(Array.from({ length: 9 }, () => [a, b]));
const save = (state: unknown) => localStorage.setItem(KEY('golf'), JSON.stringify(state));
const classes = (el: HTMLElement) => el.className.split(' ');

beforeEach(() => localStorage.clear());

describe('a saved round game', () => {
  it('is in play when it was saved before Start existed and has a round', () => {
    save({ names: ['Ana', 'Ben'], rounds: holes([[3, 4]]) });
    render(<RoundScorePad game="golf" />);
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo last hole' })).toBeInTheDocument();
  });

  it('waits at Start when it was saved before Start existed with no round', () => {
    save({ names: ['Ana', 'Ben'], rounds: [] });
    render(<RoundScorePad game="golf" />);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('keeps what it says of Start when it says so, whatever its rounds', () => {
    save({ names: ['Ana', 'Ben'], rounds: [], started: true });
    const a = render(<RoundScorePad game="golf" />);
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    a.unmount();
    save({ names: ['Ana', 'Ben'], rounds: holes([[3, 4]]), started: false });
    render(<RoundScorePad game="golf" />);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('the names before Start', () => {
  it('ask for Player 1, 2 and so on', () => {
    render(<RoundScorePad game="golf" />);
    expect(screen.getByPlaceholderText('Player 1')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Player 2')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Team/)).toBeNull();
  });

  it('ask for Team 1 and Team 2 in Euchre', () => {
    render(<RoundScorePad game="euchre" />);
    expect(screen.getByPlaceholderText('Team 1')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Team 2')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Player/)).toBeNull();
  });
});

describe('the New game button', () => {
  it('is the main button once the game is won, and quiet while it is on or a round is being fixed', () => {
    save({ names: ['Ana', 'Ben'], rounds: holes([[3, 4]]), started: true });
    const a = render(<RoundScorePad game="golf" />);
    expect(classes(screen.getByRole('button', { name: 'New game' }))).toContain('flex-1');
    expect(screen.getByRole('button', { name: 'New game' }).className).toContain(quietButtonClass);
    expect(screen.getByRole('button', { name: 'New game' }).className).not.toContain(finishedNewGameClass);
    a.unmount();
    save({ names: ['Ana', 'Ben'], rounds: NINE(5, 6), started: true });
    render(<RoundScorePad game="golf" />);
    expect(screen.getByRole('button', { name: 'New game' }).className).toBe(finishedNewGameClass);
    fireEvent.click(screen.getByRole('button', { name: 'Fix hole 1' }));
    expect(screen.getByRole('button', { name: 'New game' }).className).toContain(quietButtonClass);
    expect(screen.getByRole('button', { name: 'New game' }).className).not.toContain(finishedNewGameClass);
  });
});
