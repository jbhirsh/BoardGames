import { must } from '../../shared/must.ts';
import type { SetupCard } from '../data/setupTypes';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSheet } from '../client/campaignStore';
import { FloorResult, GameResult } from '../components/CampaignResult';
import DccPicker from '../components/DccPicker';
import HogwartsPicker from '../components/HogwartsPicker';
import { useCampaignPicker } from '../hooks/useCampaignPicker';
import { useSetupCard } from '../hooks/useSetupCard';
import { setupCardOf } from '../data/gameCards';
import { DCC } from '../utils/campaignPicker';
import type { Game } from '../data/types';
import type { Attempt } from '../utils/hogwartsCampaign';

interface Fakes {
  dcc: unknown;
  hogwarts: unknown;
  faces: Record<string, string> | null;
  still: boolean;
  record: { admin: boolean; ready: boolean; attempts: unknown[]; history: unknown[] };
}
const scenes = vi.hoisted((): Fakes => ({
  dcc: null,
  hogwarts: null,
  faces: null,
  still: false,
  record: { admin: false, ready: false, attempts: [], history: [] },
}));
vi.mock('../hooks/useScene', () => ({
  useScene: (name: 'dcc' | 'hogwarts') => scenes[name],
  useHeroFaces: () => scenes.faces,
}));
vi.mock('../hooks/useMediaQuery', () => ({ REDUCED_MOTION: 'still', useMediaQuery: () => scenes.still }));
vi.mock('../hooks/useCampaignRecord', () => ({ useCampaignRecord: () => scenes.record }));
vi.mock('../components/CampaignCastle', () => ({
  default: ({ onPick, stamped }: { onPick: (id: string) => void; stamped: string | null }) => (
    <svg data-stamped={stamped ?? ''} data-testid="castle">
      <rect data-testid="window" onClick={() => onPick('game-3')} />
    </svg>
  ),
}));
vi.mock('../components/LogAttemptSheet', () => ({
  default: ({
    picked,
    onSaved,
    onClose,
  }: {
    picked: { n: number };
    onSaved: (id: string, c: { id: string; n: number }, won: boolean) => void;
    onClose: () => void;
  }) => (
    <div>
      <span>Logging {picked.n}</span>
      <button type="button" onClick={() => onSaved('p1', { id: 'game-2', n: 2 }, true)}>
        Save won
      </button>
      <button type="button" onClick={() => onSaved('p2', { id: 'game-2', n: 2 }, false)}>
        Save lost
      </button>
      <button type="button" onClick={() => onSaved('p3', { id: 'game-7', n: 7 }, true)}>
        Save last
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
  scenes.faces = null;
  scenes.still = false;
  scenes.record = { admin: false, ready: false, attempts: [], history: [] };
});
afterEach(() => vi.restoreAllMocks());

const facesFake = Object.fromEntries(
  ['harry', 'ron', 'hermione', 'neville'].map((h) => [h, `<svg data-who="${h}"></svg>`]),
);

/** The castle picker with Game 1 just won. */
function Winning({ onGame }: { onGame: (n: number) => void }) {
  const picker = useCampaignPicker('hogwarts-battle');
  const [win, setWin] = useState<number | null>(1);
  return (
    <HogwartsPicker
      picker={picker}
      game={1}
      win={win}
      onGame={onGame}
      onPlayers={vi.fn()}
      onTries={vi.fn()}
      onWinShown={() => setWin(null)}
    />
  );
}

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
    expect(onPlayers).not.toHaveBeenCalled();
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
  return (
    <HogwartsPicker
      picker={picker}
      game={game}
      win={null}
      onGame={onGame}
      onPlayers={vi.fn()}
      onTries={onTries}
      onWinShown={vi.fn()}
    />
  );
}

describe('the castle picker', () => {
  it('picks games and heroes, two at least', () => {
    const onGame = vi.fn();
    render(<Castle game={1} onGame={onGame} onTries={vi.fn()} />);
    click(/^Game 1 with/);
    click('Game 4');
    expect(onGame).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByTestId('window'));
    expect(onGame).toHaveBeenLastCalledWith(3);
    const harry = screen.getByRole('button', { name: 'Harry' });
    fireEvent.click(harry);
    expect(harry).toHaveAttribute('aria-pressed', 'true');
    click('Ron');
    fireEvent.click(harry);
    expect(harry).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the owner her next game and tries, and runs the visitor', () => {
    scenes.record = { admin: true, ready: true, attempts: [attempt(1, true)], history: [] };
    const duel = { open: vi.fn(), at: vi.fn(), front: vi.fn(), calm: vi.fn(), tick: vi.fn() };
    const clock = { start: vi.fn(), stop: vi.fn() };
    let frame: (s: number) => void = () => {};
    scenes.hogwarts = {
      duel: () => duel,
      clock: (_: Element, f: (s: number) => void) => {
        frame = f;
        return clock;
      },
      enchant: vi.fn(),
    };
    const onGame = vi.fn();
    const onTries = vi.fn();
    render(<Castle game={1} onGame={onGame} onTries={onTries} />);
    click('Back to Game 2');
    expect(onGame).toHaveBeenLastCalledWith(2);
    click(/^Game 1 with/);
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
    const { container } = render(
      <GameResult game={game} chapter={2} onQueued={vi.fn()} onGame={vi.fn()} onWin={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('hands a first win to the picker', () => {
    scenes.record = { admin: true, ready: true, attempts: [], history: [] };
    const onGame = vi.fn();
    const onWin = vi.fn();
    render(<GameResult game={game} chapter={2} onQueued={vi.fn()} onGame={onGame} onWin={onWin} />);
    click('Log the result');
    click('Save won');
    expect(onWin).toHaveBeenCalledWith(2);
    expect(onGame).not.toHaveBeenCalled();
  });

  it.each([
    ['a game already won', [2], false],
    ['reduced motion', [], true],
  ])('moves straight on after %s', (_, won, still) => {
    owner(won);
    scenes.still = still;
    const onGame = vi.fn();
    const onWin = vi.fn();
    render(<GameResult game={game} chapter={2} onQueued={vi.fn()} onGame={onGame} onWin={onWin} />);
    click('Log the result');
    click('Save won');
    expect(onGame).toHaveBeenCalledWith(3);
    expect(onWin).not.toHaveBeenCalled();
  });

  it('moves on to the next game after a win', () => {
    scenes.still = true;
    scenes.record = { admin: true, ready: true, attempts: [], history: [] };
    const onGame = vi.fn();
    const onQueued = vi.fn();
    render(<GameResult game={game} chapter={2} onQueued={onQueued} onGame={onGame} onWin={vi.fn()} />);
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

  it('names the heroes unless the table is another size, on a card the same at every count', () => {
    const lines = [{ id: 'a', text: ['Choose a Hero to go first.'] }];
    const card: SetupCard = { counts: [2, 3, 4], tags: {}, lines: () => lines };
    const named = (filter: number, pick?: number) => {
      const picker = renderHook(() => useCampaignPicker(CAMPAIGN_GAME));
      const setup = renderHook(() => useSetupCard('crew', filter, card));
      if (pick) act(() => must(setup.result.current ?? undefined).choose(pick));
      if (pick === 3) act(() => picker.result.current.setHeroes(['harry', 'ron', 'neville']));
      return must(picker.result.current.crew(setup.result.current) ?? undefined).lines[0]?.text[0];
    };
    expect(named(0)).toBe('Choose who goes first: Harry or Hermione.');
    expect(named(4)).toBe(must(lines[0]).text[0]);
    expect(named(4, 3)).toBe('Choose who goes first: Harry, Ron, or Neville.');
  });
});

const pressed = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
const shaftFake = () => ({
  open: vi.fn(),
  stop: vi.fn(),
  draw: vi.fn(),
  onpick: vi.fn<(pick: (n: number) => void) => void>(),
});
const dungeonFake = () => {
  const shaft = shaftFake();
  const hosts: HTMLElement[] = [];
  const make = vi.fn((host: HTMLElement) => {
    hosts.push(host);
    const rail = document.createElement('div');
    rail.dataset.f = '2';
    rail.innerHTML = '<span>inside two</span>';
    host.append(rail, document.createTextNode(''), Object.assign(document.createElement('i'), { textContent: 'gap' }));
    return shaft;
  });
  return { shaft, hosts, make, scene: { make, carl: 'data:c', donut: undefined } };
};

describe('the dungeon picker, piece by piece', () => {
  it('asks nothing about a floor looked ahead to, but keeps what was just recorded', () => {
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    click('Floor 2');
    click(/^Close/);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    click('Back to Floor 1');
    expect(screen.queryByText('Looking ahead.')).toBeNull();
    click('Cleared it');
    click(/Floor 2 Next/);
    click('Floor 3');
    expect(screen.getByRole('status')).toHaveTextContent('Floor 1 cleared.');
  });

  it('names Arcade on the capsule, with nothing to go back to', () => {
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    click('Arcade');
    click('Floor 3');
    click(/^Close/);
    expect(screen.getByRole('button', { name: 'Floor 3 Arcade' })).toBeInTheDocument();
    expect(screen.queryByText('Looking ahead.')).toBeNull();
  });

  it('shows who is playing, by name and picture', () => {
    scenes.dcc = dungeonFake().scene;
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    expect(screen.getByRole('button', { name: 'Carl' }).querySelector('img')).toHaveAttribute('src', 'data:c');
    expect(screen.getByRole('button', { name: /Donut/ }).textContent).toBe('DDonut');
    expect([pressed(/Carl/), pressed(/Donut/)]).toEqual(['true', 'true']);
    click(/Carl/);
    expect([pressed(/Carl/), pressed(/Donut/)]).toEqual(['false', 'true']);
    click(/Carl/);
    click(/Donut/);
    expect([pressed(/Carl/), pressed(/Donut/)]).toEqual(['true', 'false']);
  });

  it('draws the shaft in the mode and floor picked, and stops it for good', () => {
    const { shaft, hosts, scene } = dungeonFake();
    scenes.dcc = scene;
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    expect(shaft.draw).toHaveBeenCalledTimes(2);
    expect(shaft.draw).toHaveBeenLastCalledWith({ floor: 1, camp: true, nx: 1, status: ['Next', 'Later', 'Later'] });
    fireEvent.click(screen.getByText('gap'));
    expect(screen.getByRole('button', { name: 'Floor 1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByText('inside two'));
    expect(shaft.draw).toHaveBeenLastCalledWith(expect.objectContaining({ floor: 2 }));
    click('Arcade');
    expect(shaft.draw).toHaveBeenLastCalledWith(expect.objectContaining({ camp: false }));
    const host = hosts[0];
    click(/^Close/);
    expect(shaft.stop).toHaveBeenCalledOnce();
    expect(host).toBeEmptyDOMElement();
  });

  it('builds the shaft once the scene arrives', () => {
    const fake = dungeonFake();
    render(<Dungeon onPlayers={vi.fn()} />);
    click(/Floor 1 Next/);
    scenes.dcc = fake.scene;
    click('Arcade');
    expect(fake.make).toHaveBeenCalledOnce();
  });
});

const duelFake = () => {
  const duel = { open: vi.fn(), at: vi.fn(), front: vi.fn(), calm: vi.fn(), tick: vi.fn() };
  const clock = { start: vi.fn(), stop: vi.fn() };
  const enchant = vi.fn();
  const svgs: SVGSVGElement[] = [];
  const scene = {
    duel: (svg: SVGSVGElement) => {
      svgs.push(svg);
      const mark = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      mark.dataset.duel = '';
      svg.append(mark);
      return duel;
    },
    clock: () => clock,
    enchant,
    harry: 'data:h',
  };
  return { duel, clock, enchant, svgs, scene };
};
const owner = (won: number[]) => {
  scenes.record = { admin: true, ready: true, attempts: won.map((n) => attempt(n, true)), history: [] };
};
const view = (game: number, onPlayers: (n: number) => void = vi.fn(), onWinShown: () => void = vi.fn()) => (
  <Picker game={game} onPlayers={onPlayers} onWinShown={onWinShown} />
);
function Picker(props: { game: number; onPlayers: (n: number) => void; onWinShown: () => void }) {
  const { game, onPlayers, onWinShown } = props;
  const picker = useCampaignPicker('hogwarts-battle');
  return (
    <HogwartsPicker
      picker={picker}
      game={game}
      win={null}
      onGame={vi.fn()}
      onPlayers={onPlayers}
      onTries={vi.fn()}
      onWinShown={onWinShown}
    />
  );
}

describe('the castle picker, piece by piece', () => {
  it('says when the game on screen isn’t the next, with a way back', () => {
    owner([1]);
    const { rerender } = render(view(2));
    expect(screen.getByRole('button', { name: /^Game 2 with/ })).toBeInTheDocument();
    expect(screen.queryByText(/Looking ahead|You won/)).toBeNull();
    rerender(view(3));
    expect(screen.getByText('Looking ahead.')).toBeInTheDocument();
    rerender(view(1));
    expect(screen.getByText('You won this one.')).toBeInTheDocument();
  });

  it('has no way back for a visitor, or once every game is won', () => {
    const { unmount } = render(view(3));
    expect(screen.queryByText('Looking ahead.')).toBeNull();
    unmount();
    owner([1, 2, 3, 4, 5, 6, 7]);
    render(view(3));
    expect(screen.queryByText(/Back to Game/)).toBeNull();
  });

  it('tells how many play only when the reader picks heroes', () => {
    const onPlayers = vi.fn();
    const { rerender } = render(view(1, onPlayers));
    rerender(view(2, onPlayers));
    expect(onPlayers).not.toHaveBeenCalled();
    click(/^Game 2 with/);
    click('Ron');
    expect(onPlayers).toHaveBeenLastCalledWith(3);
    click('Harry');
    expect(onPlayers).toHaveBeenLastCalledWith(2);
    expect([/^Harry$/, /^Ron$/, /^Hermione$/, /^Neville$/].map(pressed)).toEqual(['false', 'true', 'true', 'false']);
  });

  it('offers the seven games, and the Heroes’ faces once they load', () => {
    scenes.faces = facesFake;
    render(view(1));
    const capsule = screen.getByRole('button', { name: 'Game 1 with Harry and Hermione' });
    // The two picked, in the capsule.
    expect([...capsule.querySelectorAll('svg')].map((f) => f.dataset.who)).toEqual(['harry', 'hermione']);
    click(/^Game 1 with/);
    expect(screen.getByRole('dialog', { name: 'Hogwarts Campaign' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Game 7' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ron' }).querySelector('svg')).toHaveAttribute('data-who', 'ron');
  });

  it('sets off a Hero’s move when picked, for a moment', () => {
    vi.useFakeTimers();
    render(view(1));
    click(/^Game 1 with/);
    const ron = screen.getByRole('button', { name: 'Ron' });
    fireEvent.click(ron);
    expect(ron).toHaveAttribute('data-hero-hi');
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(ron).not.toHaveAttribute('data-hero-hi');
    fireEvent.click(ron);
    expect(ron).not.toHaveAttribute('data-hero-hi');
    vi.useRealTimers();
  });

  it('gives each Hero picked a whole moment, however soon after the last', () => {
    vi.useFakeTimers();
    render(view(1));
    click(/^Game 1 with/);
    click('Ron');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    click('Neville');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole('button', { name: 'Neville' })).toHaveAttribute('data-hero-hi');
    vi.useRealTimers();
  });

  it('stamps nothing with no win to show', () => {
    const fake = duelFake();
    scenes.hogwarts = fake.scene;
    const onWinShown = vi.fn();
    render(view(1, vi.fn(), onWinShown));
    click(/^Game 1 with/);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByTestId('castle').dataset.stamped).toBe('');
    expect(fake.duel.calm).not.toHaveBeenCalled();
    expect(onWinShown).not.toHaveBeenCalled();
    click(/^Close/);
    expect(onWinShown).toHaveBeenCalledOnce();
  });

  it('stamps a first win, moves on, then closes', () => {
    vi.useFakeTimers();
    owner([1]);
    const fake = duelFake();
    scenes.hogwarts = fake.scene;
    const onGame = vi.fn();
    render(<Winning onGame={onGame} />);
    expect(screen.getByRole('status')).toHaveTextContent('Game 1 won');
    expect(screen.getByTestId('castle').dataset.stamped).toBe('game-1');
    expect(fake.duel.calm).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(onGame).toHaveBeenCalledWith(2);
    act(() => {
      vi.advanceTimersByTime(3300);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.useRealTimers();
  });

  it('lets the stamp be closed early, and then moves nowhere', () => {
    vi.useFakeTimers();
    owner([1]);
    const onGame = vi.fn();
    render(<Winning onGame={onGame} />);
    click(/^Close/);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onGame).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.useRealTimers();
  });

  it('stays open when opened again after an early close', () => {
    vi.useFakeTimers();
    owner([1]);
    render(<Winning onGame={vi.fn()} />);
    click(/^Close/);
    click(/^Game 1 with/);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('brings the visitor to the game’s window, and takes it away', () => {
    const fake = duelFake();
    scenes.hogwarts = fake.scene;
    const { rerender } = render(view(1));
    click(/^Game 1 with/);
    expect(fake.enchant).toHaveBeenCalledWith(fake.svgs[0]);
    expect(fake.duel.open).toHaveBeenCalledOnce();
    expect(fake.clock.start).toHaveBeenCalledOnce();
    expect(fake.duel.at).toHaveBeenCalledTimes(2);
    rerender(view(4));
    expect(fake.duel.at).toHaveBeenLastCalledWith(4, expect.anything(), false);
    const svg = fake.svgs[0];
    click(/^Close/);
    expect(svg.querySelector('[data-duel]')).toBeNull();
  });

  it('brings the visitor once the scene arrives', () => {
    const fake = duelFake();
    render(view(1));
    click(/^Game 1 with/);
    scenes.hogwarts = fake.scene;
    click('Ron');
    expect(fake.duel.open).toHaveBeenCalledOnce();
  });
});

describe('what Game end asks', () => {
  const game = { min: 2, max: 4 } as Game;
  const log = (chapter: number, onGame: (n: number) => void, onWin: (n: number) => void = vi.fn()) => {
    owner([]);
    render(<GameResult game={game} chapter={chapter} onQueued={vi.fn()} onGame={onGame} onWin={onWin} />);
    expect(screen.queryByText(/Logging/)).toBeNull();
    click('Log the result');
    expect(screen.getByText(`Logging ${chapter}`)).toBeInTheDocument();
  };

  it.each(['Close log', 'Save lost', 'Save last'])('stays on the game, its sheet shut, after %s', (button) => {
    const onGame = vi.fn();
    const onWin = vi.fn();
    log(3, onGame, onWin);
    click(button);
    expect(screen.queryByText(/Logging/)).toBeNull();
    expect(onGame).not.toHaveBeenCalled();
    expect(onWin).not.toHaveBeenCalled();
  });
});

describe('ticks on a card cut to one floor', () => {
  it('keeps the ticks of the lines left out', () => {
    localStorage.setItem('gameroom:setup:cut', JSON.stringify(['hidden']));
    const line = { id: 'a', text: ['A'], counts: null, level: null, starts: false, sources: [] };
    const card = setupCardOf({ counts: [2], levels: false, lines: [line] });
    const { result } = renderHook(() => useSetupCard('cut', 2, card, [{ id: 'hidden' }]));
    const stored = () => JSON.parse(localStorage.getItem('gameroom:setup:cut') ?? '[]') as unknown;
    act(() => result.current?.tick('a'));
    expect(stored()).toEqual(['hidden', 'a']);
    act(() => result.current?.tick('a'));
    expect(stored()).toEqual(['hidden']);
  });
});
