import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PlayerScorePad, { type PadPlayer } from '../components/PlayerScorePad';
import { removeLast } from './helpers/removeLast';

// components/PlayerScorePad.tsx: the two calls a pad can ask for, `onPlayers` (who is at the table, whenever
// that changes) and `onClear` (whose scores were just cleared).

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

interface Pl extends PadPlayer {
  score: string;
}
const KEY = 'pad-mutants';

function Pad({ onPlayers, onClear }: { onPlayers?: (ids: number[]) => void; onClear?: (id: number) => void }) {
  return (
    <PlayerScorePad<Pl>
      storageKey={KEY}
      minPlayers={2}
      maxPlayers={4}
      blank={() => ({ score: '' })}
      valid={(r) => typeof r.score === 'string'}
      hasScores={(p) => p.score !== ''}
      form={(p, update) => (
        <input aria-label="Score" value={p.score} onChange={(e) => update({ score: e.target.value })} />
      )}
      total={(p) => Number(p.score || 0)}
      unit="pts"
      results={() => <p>done</p>}
      rules={{ lines: [], slug: 'pad' }}
      onPlayers={onPlayers}
      onClear={onClear}
    />
  );
}
const save = (ids: number[], started = true, active = 0) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({ players: ids.map((id) => ({ id, name: `P${id}`, score: '' })), active, started }),
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('onPlayers', () => {
  it('is told who is at the table as the pad opens', () => {
    save([301, 302, 303]);
    const on = vi.fn();
    render(<Pad onPlayers={on} />);
    expect(on).toHaveBeenCalledWith([301, 302, 303]);
    expect(on.mock.lastCall).toEqual([[301, 302, 303]]);
  });

  it('is told again when a player is added, and when one is taken out', () => {
    save([301, 302], false);
    const on = vi.fn();
    render(<Pad onPlayers={on} />);
    press('Add player');
    const ids = on.mock.lastCall![0] as number[];
    expect(ids).toHaveLength(3);
    expect(ids.slice(0, 2)).toEqual([301, 302]);
    expect(ids[2]).toBeGreaterThan(302);
    removeLast();
    expect(on.mock.lastCall).toEqual([[301, 302]]);
  });

  it('is told of a player taken out of the middle, with the others in order', () => {
    save([301, 302, 303], false);
    const on = vi.fn();
    render(<Pad onPlayers={on} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Player 2' }));
    expect(on.mock.lastCall).toEqual([[301, 303]]);
  });

  it('is not needed', () => {
    save([301, 302]);
    render(<Pad />);
    expect(screen.getByRole('list', { name: 'Players' })).toBeInTheDocument();
  });

  it('is not given a new callback each time the pad draws, so a typed score is not a change to tell', () => {
    save([301, 302]);
    const on = vi.fn();
    render(<Pad onPlayers={on} />);
    const before = on.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '5' } });
    // A score changes the players, so the pad tells again with the same ids.
    expect(on.mock.calls.length).toBeGreaterThan(before);
    expect(on.mock.lastCall).toEqual([[301, 302]]);
  });

  it('is told again when a callback of another identity is given', () => {
    save([301, 302]);
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Pad onPlayers={first} />);
    rerender(<Pad onPlayers={second} />);
    expect(second).toHaveBeenCalledWith([301, 302]);
  });
});

describe('onClear', () => {
  const open = (onClear?: (id: number) => void) => {
    save([301, 302], true, 1);
    render(<Pad onClear={onClear} />);
  };

  it('is told the id of the player cleared, after the scores are', () => {
    const clear = vi.fn();
    open(clear);
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '5' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear P302/);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith(302);
    expect(screen.getByLabelText('Score')).toHaveValue('');
  });

  it('is told the first player’s id when they are the one on screen', () => {
    const clear = vi.fn();
    save([301, 302], true, 0);
    render(<Pad onClear={clear} />);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear P301/);
    expect(clear).toHaveBeenCalledWith(301);
  });

  it('is not told when the clear is declined', () => {
    const clear = vi.fn();
    open(clear);
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '5' } });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    press(/^Clear P302/);
    expect(clear).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Score')).toHaveValue('5');
  });

  it('is not needed', () => {
    open();
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '5' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear P302/);
    expect(screen.getByLabelText('Score')).toHaveValue('');
  });

  it('asks in the player’s name', () => {
    open();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    press(/^Clear P302/);
    expect(ask).toHaveBeenCalledWith("Clear P302's scores?");
  });
});
