import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSheet } from '../client/campaignStore';
import { FloorResult, GameResult } from '../components/CampaignResult';
import DccPicker from '../components/DccPicker';
import HogwartsPicker from '../components/HogwartsPicker';
import { useCampaignPicker } from '../hooks/useCampaignPicker';
import { DCC } from '../utils/campaignPicker';
import type { Game } from '../data/types';
import type { Attempt } from '../utils/hogwartsCampaign';

interface Fakes {
  dcc: unknown;
  hogwarts: unknown;
  record: { admin: boolean; ready: boolean; attempts: unknown[]; history: unknown[] };
}
const scenes = vi.hoisted((): Fakes => ({
  dcc: null,
  hogwarts: null,
  record: { admin: false, ready: false, attempts: [], history: [] },
}));
vi.mock('../hooks/useScene', () => ({ useScene: (name: 'dcc' | 'hogwarts') => scenes[name] }));
vi.mock('../hooks/useCampaignRecord', () => ({ useCampaignRecord: () => scenes.record }));
vi.mock('../components/CampaignCastle', () => ({
  default: ({ onPick }: { onPick: (id: string) => void }) => (
    <svg>
      <rect data-testid="window" onClick={() => onPick('game-3')} />
    </svg>
  ),
}));
vi.mock('../components/LogAttemptSheet', () => ({
  default: ({
    onSaved,
    onClose,
  }: {
    onSaved: (id: string, c: { n: number }, won: boolean) => void;
    onClose: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => onSaved('p1', { n: 2 }, true)}>
        Save won
      </button>
      <button type="button" onClick={onClose}>
        Close log
      </button>
    </div>
  ),
}));

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const attempt = (n: number, won: boolean): Attempt => ({
  id: `a${n}`,
  chapter: { id: `game-${n}`, n, name: `Game ${n}` },
  box: 0,
  won,
  playedOn: '2026-12-01',
  players: [],
  rules: [],
});

beforeEach(() => {
  localStorage.clear();
  scenes.dcc = null;
  scenes.hogwarts = null;
  scenes.record = { admin: false, ready: false, attempts: [], history: [] };
});
afterEach(() => vi.restoreAllMocks());

function Dungeon({ onPlayers }: { onPlayers: (n: number) => void }) {
  const picker = useCampaignPicker(DCC);
  return (
    <>
      <DccPicker picker={picker} onPlayers={onPlayers} />
      <FloorResult picker={picker} />
    </>
  );
}

describe('the dungeon picker', () => {
  it('records a floor and moves on, and only looks at others', () => {
    const onPlayers = vi.fn();
    render(<Dungeon onPlayers={onPlayers} />);
    expect(onPlayers).toHaveBeenLastCalledWith(2);
    click('Defeated');
    expect(loadSheet(DCC).floors[0]?.defeats).toBe(1);
    click('Cleared it');
    expect(loadSheet(DCC).floors[0]?.done).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('Floor 1 cleared.');

    click(/Floor 2 Next/);
    click('Floor 1');
    expect(screen.getByText('You cleared this one.')).toBeInTheDocument();
    click('Floor 3');
    expect(screen.getByText('Looking ahead.')).toBeInTheDocument();
    expect(loadSheet(DCC).floors[2]?.done).toBe(false);
    click('Back to Floor 2');

    click('Arcade');
    click('Floor 3');
    click('Campaign');
    click('Carl');
    expect(onPlayers).toHaveBeenLastCalledWith(1);
    click('Donut');
    click('Carl');
    expect(onPlayers).toHaveBeenLastCalledWith(2);
  });

  it('drives the shaft and takes its picks', () => {
    const shaft = { open: vi.fn(), stop: vi.fn(), draw: vi.fn(), onpick: vi.fn<(pick: (n: number) => void) => void>() };
    const make = vi.fn((host: HTMLElement) => {
      const rail = document.createElement('button');
      rail.dataset.f = '2';
      rail.textContent = 'rail two';
      host.append(rail);
      return shaft;
    });
    scenes.dcc = { make, carl: 'data:c', donut: undefined };
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    expect(shaft.open).toHaveBeenCalledWith(1);
    click('rail two');
    expect(shaft.draw).toHaveBeenLastCalledWith(expect.objectContaining({ floor: 2 }));
    act(() => shaft.onpick.mock.calls[0]?.[0](3));
    expect(shaft.draw).toHaveBeenLastCalledWith(expect.objectContaining({ floor: 3 }));
    click(/^Close/);
    expect(shaft.stop).toHaveBeenCalled();
  });
});

function Castle({ game, onGame, onTries }: { game: number; onGame: (n: number) => void; onTries: () => void }) {
  const picker = useCampaignPicker('hogwarts-battle');
  return <HogwartsPicker picker={picker} game={game} onGame={onGame} onPlayers={vi.fn()} onTries={onTries} />;
}

describe('the castle picker', () => {
  it('picks games and heroes, two at least', () => {
    const onGame = vi.fn();
    render(<Castle game={1} onGame={onGame} onTries={vi.fn()} />);
    click('Game 1 Campaign');
    click('Game 4');
    expect(onGame).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByTestId('window'));
    expect(onGame).toHaveBeenLastCalledWith(3);
    const harry = screen.getByRole('button', { name: /Harry/ });
    fireEvent.click(harry);
    expect(harry).toHaveAttribute('aria-pressed', 'true');
    click(/Ron/);
    fireEvent.click(harry);
    expect(harry).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the owner her next game and tries, and runs the visitor', () => {
    scenes.record = { admin: true, ready: true, attempts: [attempt(1, true)], history: [] };
    const duel = { open: vi.fn(), at: vi.fn(), front: vi.fn(), tick: vi.fn() };
    const clock = { start: vi.fn(), stop: vi.fn() };
    let frame: (s: number) => void = () => {};
    scenes.hogwarts = {
      duel: () => duel,
      clock: (_: Element, f: (s: number) => void) => {
        frame = f;
        return clock;
      },
      enchant: vi.fn(),
      harry: 'data:h',
    };
    const onGame = vi.fn();
    const onTries = vi.fn();
    render(<Castle game={1} onGame={onGame} onTries={onTries} />);
    click('Back to Game 2');
    expect(onGame).toHaveBeenLastCalledWith(2);
    click('Game 1 Won');
    frame(0.1);
    expect(duel.tick).toHaveBeenCalledWith(0.1);
    expect(duel.at).toHaveBeenLastCalledWith(1, [55, 276.5], true);
    click('1 of 7 won');
    expect(onTries).toHaveBeenCalled();
    click(/^Close/);
    expect(clock.stop).toHaveBeenCalled();
  });
});

describe('logging a game from Game end', () => {
  const game = { min: 2, max: 4 } as Game;

  it('is the owner’s alone', () => {
    const { container } = render(<GameResult game={game} chapter={2} onQueued={vi.fn()} onGame={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('moves on to the next game after a win', () => {
    scenes.record = { admin: true, ready: true, attempts: [], history: [] };
    const onGame = vi.fn();
    const onQueued = vi.fn();
    render(<GameResult game={game} chapter={2} onQueued={onQueued} onGame={onGame} />);
    click('Log the result');
    click('Close log');
    click('Log the result');
    click('Save won');
    expect(onQueued).toHaveBeenCalledWith('p1');
    expect(onGame).toHaveBeenCalledWith(3);
  });
});

describe('a finished campaign', () => {
  it('says so, and cuts no other game’s cards', async () => {
    const { result } = renderHook(() => useCampaignPicker(DCC));
    act(() => result.current.recordEnd(true));
    act(() => result.current.recordEnd(true));
    act(() => result.current.recordEnd(true));
    await waitFor(() => expect(result.current.cleared).toBe(3));
    render(<FloorResult picker={result.current} />);
    expect(screen.getByRole('heading', { name: 'You finished the campaign' })).toBeInTheDocument();
    const other = renderHook(() => useCampaignPicker('catan')).result.current;
    const cards = {};
    expect(other.shape(cards)).toBe(cards);
    expect(other.shape(undefined)).toBeUndefined();
  });
});
