import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import RoundScorePad from '../components/RoundScorePad';
import type { CardGameId } from '../data/scoreCalculators';

// The pads ask through useConfirm (a sheet); these tests are about what each pad asks and does with the answer, so the sheet is answered by window.confirm's spy. The sheet itself is ConfirmSheet.test.tsx's.
vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

// How the round pad ends a game and what it shows around the result: the
// banner, the standings line while a round is fixed, the Scoring Rules card,
// the sound, and a saved Euchre game, each through the pad as it mounts.

const sounds = vi.hoisted(() => ({ playFanfare: vi.fn(), unlockSound: vi.fn(() => true), playEnd: vi.fn() }));
vi.mock('../client/tableSound', () => sounds);

const KEY = (game: CardGameId) => `gameroom:score:${game}`;
const seed = (game: CardGameId, names: string[], rounds: unknown[]) =>
  localStorage.setItem(KEY(game), JSON.stringify({ names, rounds }));
const holes = (lines: number[][]) => lines.map((scores) => ({ game: 'golf', scores }));
const NINE = (a: number, b: number) => holes(Array.from({ length: 9 }, () => [a, b]));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const standings = () => screen.getByRole('region', { name: 'Standings' });
const rulesCard = () => screen.queryByRole('button', { name: 'Scoring Rules' });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('a golf game that is over', () => {
  it('shows the winner in a banner with the total, no Scoring Rules, and no form', () => {
    seed('golf', ['Ana', 'Ben'], NINE(5, 6));
    render(<RoundScorePad game="golf" />);
    const banner = within(standings()).getByRole('status');
    expect(banner).toHaveTextContent('Ana wins.45');
    expect(rulesCard()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add hole/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'New game' })).toBeInTheDocument();
  });

  it('names a tie in the banner', () => {
    seed('golf', ['Ana', 'Ben'], NINE(5, 5));
    render(<RoundScorePad game="golf" />);
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana and Ben tie for the win.45');
  });

  it('turns the banner into a line of words, brings back the form and the rules while a hole is fixed', () => {
    seed('golf', ['Ana', 'Ben'], NINE(5, 5));
    render(<RoundScorePad game="golf" />);
    press('Fix hole 1');
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana and Ben tie for the win on 45.');
    expect(screen.getByRole('heading', { level: 2, name: 'Fix hole 1' })).toBeInTheDocument();
    expect(rulesCard()).not.toBeNull();
    press('Cancel');
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana and Ben tie for the win.45');
    expect(rulesCard()).toBeNull();
  });

  it('says a lone winner wins on their total while a hole is fixed', () => {
    seed('golf', ['Ana', 'Ben'], NINE(5, 6));
    render(<RoundScorePad game="golf" />);
    press('Fix hole 1');
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana wins on 45.');
  });

  it('keeps the Scoring Rules while the game is still being played', () => {
    seed('golf', ['Ana', 'Ben'], holes([[5, 6]]));
    render(<RoundScorePad game="golf" />);
    expect(rulesCard()).not.toBeNull();
    expect(within(standings()).getByRole('status')).toHaveTextContent('1 of 9 played.');
  });
});

describe('the sound', () => {
  it('unlocks on adding a round, and the fanfare plays once the last hole is in, not for a game opened over', () => {
    seed('golf', ['Ana', 'Ben'], holes(Array.from({ length: 8 }, () => [5, 6])));
    const { unmount } = render(<RoundScorePad game="golf" />);
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Ana' }), { target: { value: '4' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Ben' }), { target: { value: '7' } });
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    press('Add hole 9');
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana wins.');
    unmount();
    sounds.playFanfare.mockClear();
    render(<RoundScorePad game="golf" />);
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana wins.');
    expect(sounds.playFanfare).not.toHaveBeenCalled();
  });

  it('stays quiet while a round of a finished game is fixed, and plays again when its banner is back', () => {
    seed('golf', ['Ana', 'Ben'], NINE(5, 6));
    render(<RoundScorePad game="golf" />);
    press('Fix hole 1');
    expect(sounds.playFanfare).not.toHaveBeenCalled();
    press('Cancel');
    expect(within(standings()).getByRole('status')).toHaveTextContent('Ana wins.');
    expect(sounds.playFanfare).toHaveBeenCalledTimes(1);
  });
});

describe('a saved game that is Euchre', () => {
  it('opens with its rounds, though it has two partnerships and four players on the table', () => {
    seed('euchre', ['Us', 'Them'], [{ game: 'euchre', makers: 0, tricks: 3, alone: false }]);
    render(<RoundScorePad game="euchre" />);
    expect(screen.getByRole('button', { name: 'Fix hand 1' })).toBeInTheDocument();
  });

  it('starts fresh from rounds that are not a Euchre hand', () => {
    seed('euchre', ['Us', 'Them'], [{ game: 'euchre', makers: 2, tricks: 3, alone: false }]);
    render(<RoundScorePad game="euchre" />);
    expect(screen.queryByRole('button', { name: 'Fix hand 1' })).toBeNull();
  });

  it('starts fresh from a stored value that is not a saved game', () => {
    localStorage.setItem(KEY('euchre'), '7');
    render(<RoundScorePad game="euchre" />);
    expect(screen.queryByRole('button', { name: 'Fix hand 1' })).toBeNull();
    localStorage.setItem(KEY('golf'), 'null');
    render(<RoundScorePad game="golf" />);
    // Neither is a game in play, so each asks for its names first.
    expect(screen.getAllByRole('button', { name: 'Start' })).toHaveLength(2);
  });
});
