import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import GamePopup from '../components/GamePopup';
import { FilterProvider } from '../context/FilterContext';
import { PAGE_HUE, shiftHue } from '../utils/tint';
import type { Game } from '../data/types';

// CardPopup is a stand-in that keeps the props the pop-up hands it.
const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));
vi.mock('../components/CardPopup', () => ({
  default: (props: Record<string, unknown>) => {
    seen.props = props;
    return <>{props.heroControls as ReactNode}</>;
  },
}));
const pagerSeen = vi.hoisted(() => ({ go: undefined as ((to: number) => void) | undefined }));
vi.mock('../components/PopupPager', () => ({
  VersionDots: () => null,
  default: ({ pager }: { pager: { go: (to: number) => void } }) => {
    pagerSeen.go = pager.go;
    return null;
  },
}));

afterEach(cleanup);

const sub = (over: Record<string, unknown>) => ({
  slug: 'sub',
  name: 'Sub',
  kind: 'expansion',
  desc: '',
  min: 1,
  max: 4,
  dur: '30 min',
  mins: 30,
  players: '1-4',
  ...over,
});

const game = (over: Record<string, unknown> = {}) =>
  ({
    id: 'g',
    slug: 'g',
    name: 'Game',
    img: '/g.png',
    imgEdge: '#336699',
    players: '2-4',
    dur: '60 min',
    kw: ['cooperative'],
    detail: 'Game detail',
    short: 'Game short',
    subgames: [],
    ...over,
  }) as unknown as Game;

function open(g: Game, startAt?: string) {
  render(
    <MemoryRouter>
      <FilterProvider>
        <GamePopup game={g} {...(startAt ? { shown: { name: startAt } } : {})} onClose={() => {}} />
      </FilterProvider>
    </MemoryRouter>,
  );
  return seen.props!;
}

describe('GamePopup, on the game', () => {
  it('shows the game’s own colour, words and keywords, with no pager or tag for a game alone', () => {
    const p = open(game());
    expect(p.imgEdge).toBe('#336699');
    expect(p.heroControls).toBe(false);
    expect(p.tag).toBeFalsy();
    expect(p.kw).toEqual(['cooperative']);
    expect(p.detail).toBe('Game detail');
  });

  it('keeps the colour unshifted on the first page of a game with pages', () => {
    const p = open(game({ subgames: [sub({ slug: 's1', name: 'One' })] }));
    expect(p.imgEdge).toBe('#336699');
    expect(p.heroControls).toBeTruthy();
    expect(p.tag).toBeFalsy();
  });
});

describe('GamePopup, turned to a game inside it', () => {
  it('hands over the game’s colour as it is on the first page, not turned by nothing', () => {
    const p = open(game({ imgEdge: '#AA3366', subgames: [sub({ slug: 's1', name: 'One' })] }));
    expect(p.imgEdge).toBe('#AA3366');
  });

  it('turns the colour round for each page that shares the game’s art', () => {
    const p = open(game({ subgames: [sub({ slug: 's1', name: 'One' })] }), 'One');
    expect(p.imgEdge).toBe(shiftHue('#336699', PAGE_HUE));
    expect(p.imgEdge).not.toBe('#336699');
  });

  it('takes the page’s own colour where it has its own art, or its deck icon’s', () => {
    let p = open(game({ subgames: [sub({ slug: 's1', name: 'One', img: '/one.png', imgEdge: '#aa0000' })] }), 'One');
    expect(p.imgEdge).toBe('#aa0000');
    p = open(game({ subgames: [sub({ slug: 'hearts', name: 'Hearts', img: '/h.png' })] }), 'Hearts');
    expect(p.imgEdge).toBe('#c23b4a');
  });

  it('leads a version’s name with the game’s unless it already starts with it', () => {
    expect(open(game({ subgames: [sub({ slug: 's1', name: 'One' })] }), 'One').name).toBe('Game: One');
    expect(open(game({ subgames: [sub({ slug: 's2', name: 'Game Duel' })] }), 'Game Duel').name).toBe('Game Duel');
  });

  it('names the kind in a tag, and its own keywords and words ahead of the game’s', () => {
    const own = sub({ slug: 's1', name: 'One', kw: ['party'], detail: 'Sub detail', short: 'Sub short' });
    let p = open(game({ subgames: [own] }), 'One');
    expect(p.tag).toBeTruthy();
    expect(p.kw).toEqual(['party']);
    expect(p.detail).toBe('Sub detail');
    p = open(game({ subgames: [sub({ slug: 's2', name: 'Two' })] }), 'Two');
    expect(p.detail).toBe('Game detail');
    expect(p.kw).toEqual(['cooperative']);
  });

  it('shows no tag for a card game inside a deck', () => {
    const p = open(game({ subgames: [sub({ slug: 'hearts', name: 'Hearts', kind: 'card-game' })] }), 'Hearts');
    expect(p.tag).toBeFalsy();
  });
});

describe('GamePopup’s foot', () => {
  it('holds the version dots and Play only for a game with pages or a play page', () => {
    expect(open(game()).foot).toBeFalsy();
    cleanup();
    expect(open(game({ subgames: [sub({})] })).foot).toBeTruthy();
    cleanup();
    expect(open(game({ rules: '/g.pdf' })).foot).toBeTruthy();
  });
});

describe('GamePopup, turning its page', () => {
  it('says which way the page turned: none on opening, forward to a later page, back to an earlier one', () => {
    open(game({ subgames: [sub({ slug: 's1', name: 'One' }), sub({ slug: 's2', name: 'Two' })] }), 'One');
    expect(seen.props!.turn).toBe(0);
    act(() => pagerSeen.go!(2));
    expect(seen.props!.turn).toBe(1);
    act(() => pagerSeen.go!(1));
    expect(seen.props!.turn).toBe(-1);
  });
});

describe('GamePopup’s pencil', () => {
  type Pencil = {
    props: { name: string; large: boolean; target: () => { id: string; part?: { slug: string; name: string } } };
  };

  it('is the large pencil over the art, for the game itself while the pop-up shows the game', () => {
    const { props } = open(game({ subgames: [sub({ slug: 's1', name: 'One' })] })).artEdit as Pencil;
    expect(props.large).toBe(true);
    expect(props.name).toBe('Game');
    expect(props.target()).toMatchObject({ id: 'g', name: 'Game' });
    expect(props.target().part).toBeUndefined();
  });

  it('edits the game inside it that the pop-up is turned to, so its cards open', () => {
    const { props } = open(game({ subgames: [sub({ slug: 's1', name: 'One' })] }), 'One').artEdit as Pencil;
    expect(props.target().part).toEqual({ slug: 's1', name: 'One' });
  });
});
