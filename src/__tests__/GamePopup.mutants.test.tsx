import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';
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
    return null;
  },
}));
vi.mock('../components/PopupPager', () => ({ default: () => null }));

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
