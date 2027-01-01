import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CampaignCastle from '../components/CampaignCastle';
import { GAME_WINDOWS } from '../data/castleDrawing';
import { GAMES, type Attempt } from '../utils/hogwartsCampaign';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubResizeObserver } from './helpers/stubResizeObserver';

// The castle is one large drawing, so these hold it shape for shape. A change to it shows in the snapshot. A tap on a
// window picks its game.

afterEach(() => vi.unstubAllGlobals());

const won = (games: number): Attempt[] =>
  GAMES.slice(0, games).map((chapter) => ({
    id: chapter.id,
    chapter,
    box: 0,
    won: true,
    playedOn: '2026-12-20',
    players: ['Ana', 'Ben'],
    rules: [],
  }));

const draw = (games: number, stamped: string | null, reduced: boolean) => {
  stubMatchMedia(reduced);
  const next = GAMES[games]?.id ?? '';
  return render(<CampaignCastle attempts={won(games)} selected={next} stamped={stamped} onPick={() => {}} />).container
    .firstChild;
};

describe('the castle', () => {
  it('draws three games won, the third just now, with everything moving', () => {
    expect(draw(3, 'game-3', false)).toMatchSnapshot();
  });

  it('draws all seven won, people in the hall, and holds still when less motion is asked for', () => {
    expect(draw(7, null, true)).toMatchSnapshot();
  });

  it('keeps the next window shut, ringed only if picked', () => {
    stubMatchMedia(false);
    const { container } = render(
      <CampaignCastle attempts={won(1)} selected="game-1" stamped={null} onPick={() => {}} />,
    );
    const next = container.querySelector('[data-next="true"]');
    expect(next?.querySelector('[data-ring]')).toBeNull();
    expect(next?.querySelector('path')).toHaveClass('fill-castle-shut');
  });

  it('picks the game whose window is tapped, won or not, and nothing between them', () => {
    stubMatchMedia(false);
    const onPick = vi.fn<(id: string) => void>();
    const { container } = render(<CampaignCastle attempts={won(1)} selected="game-1" stamped={null} onPick={onPick} />);
    const tap = container.querySelector<HTMLButtonElement>('[data-shortcut]')!;
    // Drawn at twice its size, 10 in and 20 down.
    tap.getBoundingClientRect = () => new DOMRect(10, 20, 740, 768);
    const at = (n: number, dx = 0, dy = 0) => {
      const { cx, top } = GAME_WINDOWS[n - 1];
      fireEvent.click(tap, { clientX: 10 + 2 * (cx + dx), clientY: 20 + 2 * (top + 14.5 + dy) });
    };
    for (const { n } of GAMES) at(n);
    // Near enough to Game 2's window, and then past its reach.
    at(2, 18, 18);
    at(2, 27);
    expect(onPick.mock.calls.map(([id]) => id)).toEqual([...GAMES.map((g) => g.id), 'game-2']);
  });

  it('gets more sky in a box taller than its drawing, and none while it has no width', () => {
    stubMatchMedia(false);
    const observer = stubResizeObserver();
    const { container } = render(<CampaignCastle attempts={[]} selected="game-1" stamped={null} onPick={() => {}} />);
    const box = container.firstElementChild!;
    const viewBox = () => container.querySelector('svg')!.getAttribute('viewBox');
    const size = (width: number, height: number) => {
      Object.defineProperty(box, 'clientWidth', { configurable: true, value: width });
      Object.defineProperty(box, 'clientHeight', { configurable: true, value: height });
      act(() => observer.resize(width));
    };
    size(0, 500);
    expect(viewBox()).toBe('0 0 370 384');
    size(370, 484);
    expect(viewBox()).toBe('0 -100 370 484');
    size(370, 300);
    expect(viewBox()).toBe('0 0 370 384');
  });
});
