import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useLayoutEffect, type ReactNode } from 'react';
import GameCollection from '../components/GameCollection';
import { FilterProvider } from '../context/FilterContext';
import { useFilter, useFilterDispatch } from '../context/useFilter';
import type { FilterAction } from '../context/filterReducer';
import type { Game } from '../data/types';
import {
  canGlide,
  coversReady,
  fadeWhereItWas,
  readyNearScreen,
  slideIn,
  whenTransitionEnds,
} from '../components/glide';
import { pageArt } from '../data/deckIcons';
import { CollectionFixture } from './helpers/GamesFixture';
import { THREE_GAMES } from './helpers/wishlist';

/** Every `<ViewTransition>` drawn, with what it was told to do. */
const drawn = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  ViewTransition: ({ children, ...props }: { children: ReactNode }) => {
    drawn.push(props);
    return children;
  },
}));
vi.mock('../components/glide', async (actual) => ({
  ...(await actual<typeof import('../components/glide')>()),
  canGlide: vi.fn(() => true),
  coversReady: vi.fn(),
  fadeWhereItWas: vi.fn(),
  readyNearScreen: vi.fn(),
  slideIn: vi.fn(),
  whenTransitionEnds: vi.fn(),
}));
const real = await vi.importActual<typeof import('../components/glide')>('../components/glide');

const [A, B, C] = THREE_GAMES;
let dispatch: (action: FilterAction) => void;
function Grab() {
  const own = useFilterDispatch();
  useLayoutEffect(() => {
    dispatch = own;
  }, [own]);
  return null;
}

const page = (collection: Game[] = THREE_GAMES, hidden = false) => (
  <MemoryRouter>
    <CollectionFixture collection={collection}>
      <FilterProvider>
        <Grab />
        <GameCollection hidden={hidden} />
      </FilterProvider>
    </CollectionFixture>
  </MemoryRouter>
);

/** The collection's own games, not Coming Soon's below. */
const names = () =>
  within(screen.getByRole('region', { name: 'Our Collection' }))
    .getAllByRole('button', { name: /^More about / })
    .map((b) => b.getAttribute('aria-label')!.slice(11));
const root = () => document.documentElement;
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const act_ = (action: FilterAction) => act(() => Promise.resolve(dispatch(action)));
/** The latest a `<ViewTransition>` of this name was told. */
const told = (name: string) => drawn.findLast((p) => p.name === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(canGlide).mockReturnValue(true);
  vi.mocked(coversReady).mockReset().mockImplementation(real.coversReady);
  vi.mocked(whenTransitionEnds).mockReset().mockImplementation(real.whenTransitionEnds);
  vi.mocked(fadeWhereItWas).mockReset();
  vi.mocked(readyNearScreen).mockReset();
  vi.mocked(slideIn).mockReset();
  drawn.length = 0;
  window.scrollTo = vi.fn();
  document.getAnimations = () => [];
  // The first two games are on the screen.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = this.id === `game-${C.slug}` ? 2000 : 200;
    return { top, bottom: top + 100, left: 0, height: 100 } as DOMRect;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'getAnimations');
  delete root().dataset.gliding;
  root().removeAttribute('data-typing');
});

const QUICK: FilterAction = { type: 'SET_SORT', payload: 'long' };
const sortedNames = () => [...THREE_GAMES].sort((x, y) => y.mins - x.mins).map((g) => g.name);

describe('the collection gliding', () => {
  it('changes at once for keywords that leave the same games', async () => {
    // One game: the file's first draw runs far slower, so it is this small one.
    render(page([A]));
    await act_({ type: 'SET_PLAYERS', payload: 0 });
    await tick(150);
    expect(root().dataset.gliding).toBeUndefined();
  });

  it('holds the old list until the covers are ready, then gives it the new one', async () => {
    render(page());
    const before = names();
    await act_(QUICK);
    expect(names()).toEqual(before);
    expect(root().dataset.gliding).toBeUndefined();
    await tick(150);
    expect(names()).toEqual(sortedNames());
    expect(root().dataset.gliding).toBe('glide');
    expect(root()).not.toHaveAttribute('data-typing');
    await tick(1100);
    expect(root().dataset.gliding).toBeUndefined();
  });

  it('tells the games on the screen to glide, and only those', async () => {
    render(page());
    await act_(QUICK);
    await tick(150);
    const moving = drawn.filter((p) => p.name === `item-${A.slug}` && p.update === 'glide');
    expect(moving.length).toBeGreaterThan(0);
    expect(moving[0]).toMatchObject({ update: 'glide', share: 'glide', exit: 'glide', enter: 'none' });
    expect(drawn.some((p) => p.name === `item-${C.slug}` && p.update === 'glide')).toBe(false);
    // Once the new list is drawn, nothing else moves them.
    expect(told(`item-${A.slug}`)).toMatchObject({ update: 'none', share: 'none', exit: 'none', enter: 'none' });
  });

  it('flips the covers from rows to cards', async () => {
    render(page());
    await act_({ type: 'SET_VIEW', payload: 'grid' });
    await tick(150);
    expect(root().dataset.gliding).toBe('flip');
    expect(drawn.some((p) => p.name === `cover-${A.slug}` && p.share === 'cover')).toBe(true);
    expect(drawn.some((p) => p.name === `cover-${C.slug}` && p.share === 'cover')).toBe(false);
    expect(drawn.some((p) => p.name === `item-${A.slug}` && p.update === 'glide')).toBe(false);
    expect(document.querySelector('.game-card')).not.toBeNull();
  });

  it('says a search is being typed', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    expect(names()).toEqual([B.name]);
    expect(root()).toHaveAttribute('data-typing');
    await tick(1100);
    expect(root()).not.toHaveAttribute('data-typing');
  });

  it('brings every game back from none with each one fading in', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: 'zzzz' });
    await tick(150);
    expect(screen.getByText('No games match your filters.')).toBeInTheDocument();
    expect(drawn.at(-1)).toMatchObject({ default: 'none' });
    drawn.length = 0;
    await act_({ type: 'CLEAR_ALL' });
    await tick(150);
    expect(names()).toHaveLength(3);
    expect(drawn.some((p) => p.name === `item-${C.slug}` && p.enter === 'glide')).toBe(true);
  });

  it('goes to the latest choice when another comes while the first waits', async () => {
    render(page());
    await act_(QUICK);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    expect(names()).toEqual([B.name]);
  });

  it('waits for an open sheet to close', async () => {
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('role', 'dialog');
    render(page());
    const before = names();
    await act_(QUICK);
    await tick(2000);
    expect(names()).toEqual(before);
    await act(() => Promise.resolve(sheet.remove()));
    await tick(150);
    expect(names()).toEqual(sortedNames());
  });

  it('keeps the section in reach in the same draw as the new list', async () => {
    render(page());
    const section = document.querySelector('section')!;
    section.getBoundingClientRect = () => ({ top: -200 }) as DOMRect;
    await act_(QUICK);
    expect(vi.spyOn(window, 'scrollTo')).not.toHaveBeenCalled();
    await tick(150);
    expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledTimes(1);
  });

  it('shows new data at once', async () => {
    const { rerender } = render(page());
    rerender(page([A, B]));
    expect(names()).toHaveLength(2);
    await tick(150);
    expect(root().dataset.gliding).toBeUndefined();
  });

  it('changes at once while the list is hidden under the wishlist', async () => {
    render(page(THREE_GAMES, true));
    await act_({ type: 'SET_COLLECTION', payload: 'want' });
    await act_(QUICK);
    expect(root().dataset.gliding).toBeUndefined();
    await tick(150);
    expect(root().dataset.gliding).toBeUndefined();
  });

  it('changes at once where nothing can glide', async () => {
    vi.mocked(canGlide).mockReturnValue(false);
    render(page());
    await act_(QUICK);
    expect(names()).toEqual(sortedNames());
    await tick(150);
    expect(root().dataset.gliding).toBeUndefined();
  });
});

/** What a `<ViewTransition>` hands its handlers. */
const instance = {} as Parameters<typeof fadeWhereItWas>[0];
type Handler = (t: typeof instance) => unknown;
const call = (props: Record<string, unknown>, handler: 'onUpdate' | 'onShare') => (props[handler] as Handler)(instance);
/** The stand-in's transitions, which alone have no name. */
const standIns = () => drawn.filter((p) => p.name === undefined);
/** Covers ready at once, so only the move's own task is left to run. */
const readyAtOnce = () => vi.mocked(coversReady).mockResolvedValue([]);

describe('a list sorted by votes', () => {
  it('glides when new counts move its games', async () => {
    const view = render(page());
    await act_({ type: 'SET_SORT', payload: 'votes' });
    await tick(150);
    await tick(1100);
    const before = names();
    view.rerender(page([A, B]));
    expect(names()).toEqual(before);
    await tick(150);
    expect(names()).toHaveLength(2);
    expect(root().dataset.gliding).toBe('glide');
  });

  it('is left be when new data keeps every game in place', async () => {
    const view = render(page());
    await act_({ type: 'SET_SORT', payload: 'votes' });
    await tick(150);
    await tick(1100);
    view.rerender(page([...THREE_GAMES]));
    await tick(150);
    expect(root().dataset.gliding).toBeUndefined();
  });
});

describe('what a gliding game is told', () => {
  it('fades a moving game where it was, and leaves a still one be', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    const moving = drawn.find((p) => p.name === `item-${B.slug}` && p.update === 'glide')!;
    call(moving, 'onUpdate');
    call(moving, 'onShare');
    expect(vi.mocked(fadeWhereItWas).mock.calls).toEqual([
      [instance, B.slug, true],
      [instance, B.slug, true],
    ]);
    vi.mocked(fadeWhereItWas).mockClear();
    call(told(`item-${B.slug}`), 'onUpdate');
    expect(fadeWhereItWas).not.toHaveBeenCalled();
    // No cover grows in a glide.
    expect(drawn.some((p) => p.share === 'cover')).toBe(false);
  });

  it('fades a flipping cover where it was, and leaves a still one be', async () => {
    render(page());
    await act_({ type: 'SET_VIEW', payload: 'grid' });
    await tick(150);
    call(
      drawn.find((p) => p.name === `cover-${A.slug}` && p.share === 'cover')!,
      'onShare',
    );
    expect(vi.mocked(fadeWhereItWas).mock.calls).toEqual([[instance, A.slug, false, true]]);
    vi.mocked(fadeWhereItWas).mockClear();
    call(told(`cover-${A.slug}`), 'onShare');
    expect(fadeWhereItWas).not.toHaveBeenCalled();
  });

  it('fades the stand-in in only as part of a glide', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: 'zzzz' });
    await tick(150);
    expect(standIns().some((p) => p.enter === 'auto' && p.exit === 'auto')).toBe(true);
    expect(standIns().at(-1)).toMatchObject({ enter: 'none', exit: 'none' });
  });
});

describe('when the list glides', () => {
  it('changes at once between the collection and the wishlist, both ways', async () => {
    render(page());
    for (const collection of ['want', 'own'] as const) {
      // With a new order too, which alone would glide.
      await act(() => {
        dispatch({ type: 'SET_COLLECTION', payload: collection });
        dispatch(collection === 'want' ? QUICK : { type: 'SET_SORT', payload: 'az' });

        return Promise.resolve();
      });
      await tick(150);
    }
    expect(coversReady).not.toHaveBeenCalled();
  });

  it('glides from one game to another', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: A.name });
    await tick(1300);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    expect(names()).toEqual([A.name]);
    await tick(150);
    expect(names()).toEqual([B.name]);
  });

  it('glides for a new sort that leaves the order alone', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: A.name });
    await tick(1300);
    vi.mocked(coversReady).mockClear();
    await act_(QUICK);
    await tick(150);
    expect(coversReady).toHaveBeenCalledTimes(1);
  });

  it('changes at once for a search that keeps every game in place', async () => {
    render(page());
    await act_({ type: 'SET_SEARCH', payload: A.name });
    await tick(1300);
    vi.mocked(coversReady).mockClear();
    await act_({ type: 'SET_SEARCH', payload: A.name.slice(0, -1) });
    await tick(150);
    expect(coversReady).not.toHaveBeenCalled();
  });

  it('glides from the list a change at once left', async () => {
    render(page());
    vi.mocked(canGlide).mockReturnValue(false);
    await act_(QUICK);
    vi.mocked(canGlide).mockReturnValue(true);
    await act_({ type: 'SET_SORT', payload: 'az' });
    expect(names()).toEqual(sortedNames());
  });
});

describe('a cover outside the list', () => {
  it('stays put', async () => {
    const { FlipCover } = await import('../components/GlidingResults');
    render(<FlipCover>cover</FlipCover>);
    expect(drawn).toHaveLength(0);
  });
});

describe('getting ready to glide', () => {
  it('waits for the covers on the screen and two more, skipping a game with no picture', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 2000, bottom: 2100 } as DOMRect);
    const [first, second, third] = [...THREE_GAMES].sort((x, y) => y.mins - x.mins);
    render(page(THREE_GAMES.map((g) => (g === first ? { ...g, img: undefined } : g))));
    await act_(QUICK);
    expect(pageArt(second, undefined)).toBeDefined();
    expect(pageArt(third, undefined)).toBeDefined();
    expect(coversReady).toHaveBeenCalledWith(
      [pageArt({ ...first, img: undefined }, undefined), pageArt(second, undefined)].filter(Boolean),
    );
  });

  it('readies the list before the move and after it, and slides what arrives', async () => {
    render(page());
    const seen: string[][] = [];
    vi.mocked(readyNearScreen).mockImplementation(() => void seen.push(names()));
    const before = names();
    await act_(QUICK);
    await tick(150);
    expect(seen).toEqual([before, sortedNames()]);
    expect(slideIn).toHaveBeenCalledTimes(1);
    const [, was, stayed, typing] = vi.mocked(slideIn).mock.calls[0];
    expect(was).toHaveLength(3);
    expect([...stayed].sort()).toEqual([A.slug, B.slug].sort());
    expect(typing).toBe(false);
  });

  it('slides nothing between rows and cards', async () => {
    render(page());
    await act_({ type: 'SET_VIEW', payload: 'grid' });
    await tick(150);
    expect(slideIn).not.toHaveBeenCalled();
  });

  it('drops a move another choice overtakes while its covers load', async () => {
    let late!: () => void;
    vi.mocked(coversReady).mockReturnValueOnce(new Promise((done) => (late = () => done([]))));
    render(page());
    await act_(QUICK);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await act(() => Promise.resolve(late()));
    await tick(150);
    // Before the move and after it, for the latest choice alone.
    expect(readyNearScreen).toHaveBeenCalledTimes(2);
  });

  it('drops a move another choice overtakes as it is about to start', async () => {
    readyAtOnce();
    render(page());
    const flag = vi.spyOn(root(), 'toggleAttribute');
    await act_(QUICK);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    expect(flag).toHaveBeenCalledTimes(1);
  });

  it('tidies up only when the last move ends', async () => {
    const ends: Array<() => void> = [];
    vi.mocked(whenTransitionEnds).mockImplementation((then) => void ends.push(then));
    render(page());
    await act_(QUICK);
    await tick(150);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    act(() => ends[0]());
    expect(root().dataset.gliding).toBe('glide');
    act(() => ends[1]());
    expect(root().dataset.gliding).toBeUndefined();
  });
});

describe('waiting for a sheet', () => {
  const openSheet = () => {
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('role', 'dialog');
    return sheet;
  };
  const elsewhere = () =>
    act(() => Promise.resolve(void document.body.appendChild(document.createElement('i')).remove()));

  it('keeps waiting while something else on the page changes, then goes once', async () => {
    const sheet = openSheet();
    render(page());
    await act_(QUICK);
    await elsewhere();
    await tick(150);
    expect(coversReady).not.toHaveBeenCalled();
    await act(() => Promise.resolve(sheet.remove()));
    await elsewhere();
    await tick(150);
    expect(coversReady).toHaveBeenCalledTimes(1);
  });

  it('goes only to the latest choice made while the sheet is open', async () => {
    const sheet = openSheet();
    render(page());
    await act_(QUICK);
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await act(() => Promise.resolve(sheet.remove()));
    await tick(150);
    expect(coversReady).toHaveBeenCalledTimes(1);
  });

  it('drops a move overtaken between the sheet closing and its start', async () => {
    const sheet = openSheet();
    render(page());
    await act_(QUICK);
    await act(() => Promise.resolve(sheet.remove()));
    await act_({ type: 'SET_SEARCH', payload: B.name });
    await tick(150);
    expect(readyNearScreen).toHaveBeenCalledTimes(2);
  });
});

describe('the search box', () => {
  function Heard() {
    return <output>{useFilter().state.search}</output>;
  }
  /** A letter only the browser's own listener hears: React's, at the root, takes no unbubbled input. */
  const type = (box: HTMLElement, value: string) =>
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', value, box);
      box.dispatchEvent(new Event('input'));

      return Promise.resolve();
    });

  it('takes a letter the browser hears while React does not, until it is gone', async () => {
    const { default: SearchInput } = await import('../components/FilterBar/SearchInput');
    const { unmount } = render(
      <MemoryRouter>
        <FilterProvider>
          <SearchInput />
          <Heard />
        </FilterProvider>
      </MemoryRouter>,
    );
    const box = screen.getByRole('textbox');
    await type(box, 'c');
    expect(screen.getByRole('status')).toHaveTextContent('c');
    fireEvent.change(box, { target: { value: 'ca' } });
    expect(screen.getByRole('status')).toHaveTextContent('ca');
    const removed = vi.spyOn(box, 'removeEventListener');
    unmount();
    expect(removed).toHaveBeenCalledWith('input', expect.any(Function));
  });
});
