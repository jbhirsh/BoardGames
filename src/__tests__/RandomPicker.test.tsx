import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useParams, type Location } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FilterBar from '../components/FilterBar/FilterBar';
import RandomPicker from '../components/RandomPicker';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { PlayLogContext } from '../context/playLogValue';
import type { Game } from '../data/types';
import { initialFilterState } from '../data/initialFilterState';
import { filterGames } from '../utils/filterGames';
import { cameFromList } from '../utils/fromList';
import { rulesURL } from '../utils/urls';
import { SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';
import { fakeLog } from './helpers/padLog';
import * as playsApi from '../client/playsApi';

// Pick for us, the fortune draw. Math.random is pinned to 0 unless a test says otherwise. Each card
// is then the first game left, put before the ones dealt. So the last is the list's first game.

/** The rules page's stand-in: which book, and the state it was reached with. */
function RulesStub() {
  const { slug, part } = useParams();
  const location: Location<unknown> = useLocation();
  return <div data-from-list={String(cameFromList(location.state))}>{`rules page ${slug}/${part ?? ''}`}</div>;
}

const Url = () => <output data-testid="url">{useLocation().search}</output>;

interface Setup {
  url?: string;
  collection?: Game[];
  over?: Partial<React.ComponentProps<typeof CollectionFixture>>;
  admin?: boolean;
  log?: Partial<ReturnType<typeof fakeLog>> | { pending: unknown[] };
  picker?: React.ReactNode;
}

function renderPicker({ url = '/', collection = SHELF, over, admin = false, log, picker }: Setup = {}) {
  return render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: async () => {} }}>
      <PlayLogContext.Provider value={{ ...fakeLog(), ...log } as React.ContextType<typeof PlayLogContext>}>
        <MemoryRouter initialEntries={[url]}>
          <CollectionFixture collection={collection} {...over}>
            <FilterProvider>
              <Url />
              <FilterBar />
              <section id="collection">
                <h2 tabIndex={-1} data-focus-target="title">
                  Our Collection
                </h2>
              </section>
              {picker ?? <RandomPicker />}
              <Routes>
                <Route path="/rules/:slug/:part?" element={<RulesStub />} />
                <Route path="*" element={null} />
              </Routes>
            </FilterProvider>
          </CollectionFixture>
        </MemoryRouter>
      </PlayLogContext.Provider>
    </AuthContext.Provider>,
  );
}

/** Games with nothing inside, in the list's own order. */
const plain = filterGames(SHELF, initialFilterState).filter((g) => !g.subgames?.length);
const trigger = () => screen.getByRole('button', { name: 'Pick for us' });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const open = () => fireEvent.click(trigger());
const cards = () => screen.queryAllByRole('button', { name: /^Flip card \d of \d$/ });
/** Turns over a card, by default the last: the first game of the list. */
const flip = (at = cards().length - 1) => fireEvent.click(cards()[at]!);
const close = () => press('Close');
const dialog = () => screen.getByRole('dialog');
const picked = () => dialog().getAttribute('aria-label')!.replace('Tonight, play — ', '');
const status = () => within(dialog()).getByRole('status').textContent;
const liveRegion = () => document.querySelector('[aria-live="polite"][aria-atomic="true"]')!.textContent;
const key = (init: KeyboardEventInit) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', init)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27, 20));
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the Pick for us button', () => {
  it('is on while games match, and off with the reason when none do', () => {
    renderPicker();
    expect(trigger()).toBeEnabled();
    expect(trigger()).not.toHaveAttribute('title');
    fireEvent.change(screen.getByPlaceholderText('Search games...'), { target: { value: '__no_such_game__' } });
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveAttribute('title', 'No games match your filters');
  });

  it('blames the filters only once the collection is in', () => {
    renderPicker({ collection: [], over: { collectionStatus: 'loading' } });
    expect(trigger()).toBeDisabled();
    expect(trigger()).not.toHaveAttribute('title');
  });

  it("carries the dice and the bar's size in the phone bar alone, and hides while the wishlist shows", () => {
    const header = renderPicker();
    expect(trigger().querySelector('svg')).toBeNull();
    expect(trigger()).not.toHaveClass('phone-action');
    header.unmount();
    const bar = renderPicker({ picker: <RandomPicker variant="bar" /> });
    expect(trigger()).toHaveClass('pick-btn', 'phone-action');
    expect(trigger().querySelector('svg')).not.toBeNull();
    bar.unmount();
    renderPicker({ picker: <RandomPicker variant="bar" hidden /> });
    expect(screen.queryByRole('button', { name: 'Pick for us' })).toBeNull();
  });
});

describe('the deal', () => {
  it('deals five cards face down, naming no game', () => {
    renderPicker();
    open();
    expect(dialog()).toHaveAccessibleName('Fortune draw');
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual([1, 2, 3, 4, 5].map((n) => `Flip card ${n} of 5`));
    expect(status()).toBe(`5 dealt from ${SHELF.length} games`);
    expect(within(dialog()).getByRole('status')).not.toHaveClass('mt-10');
    expect(screen.queryByRole('button', { name: 'View rules' })).toBeNull();
    expect(liveRegion()).toBe('');
  });

  it('deals fewer from a short list, four of them two by two', () => {
    renderPicker({ collection: plain.slice(0, 4) });
    open();
    expect(cards()).toHaveLength(4);
    expect(screen.getByRole('group', { name: 'Face-down cards' }).className).toContain('*2+14px');
    close();
    renderPicker({ collection: plain.slice(0, 3) });
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick for us' })[1]!);
    expect(cards()).toHaveLength(3);
    expect(screen.getByRole('group', { name: 'Face-down cards' }).className).toContain('*3+28px');
  });

  it('deals the cards in one after another, and afresh on Deal again', () => {
    renderPicker();
    open();
    const first = cards();
    expect(first.map((c) => c.style.getPropertyValue('--turn'))).toEqual(['-5deg', '1deg', '5deg', '-3deg', '4deg']);
    expect(first.map((c) => c.style.animationDelay)).toEqual(['0s', '0.11s', '0.22s', '0.33s', '0.44s']);
    expect((first[1]!.lastElementChild as HTMLElement).style.animationDelay).toBe('1.42s');
    press('Deal again');
    expect(cards()).toHaveLength(5);
    expect(cards()[0]).not.toBe(first[0]);
  });
});

describe('a card turned over', () => {
  it('is tonight’s game, with its line, why, View rules and Deal again', () => {
    renderPicker({ collection: plain });
    open();
    flip();
    const [game] = plain;
    expect(picked()).toBe(game!.name);
    expect(within(dialog()).getByRole('heading', { name: game!.name })).toBeInTheDocument();
    expect(screen.getByText(game!.short)).toBeInTheDocument();
    expect(screen.getByText(`${game!.players} players`)).toBeInTheDocument();
    expect(screen.getByText(game!.dur)).toBeInTheDocument();
    expect(screen.getByText(`One of ${plain.length} games`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View rules' })).toBeInTheDocument();
    expect(liveRegion()).toBe(`Tonight, play — ${game!.name}`);
    expect(cards()).toHaveLength(0);
    close();
    expect(liveRegion()).toBe('');
  });

  it('is the card tapped, not another', () => {
    renderPicker({ collection: plain });
    open();
    flip(0);
    expect(picked()).toBe(plain[4]!.name);
  });

  it('flies from where it lay, while the others fall from where they lay', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const frame = this.parentElement?.getAttribute('aria-label') === 'Face-down cards';
      const at = frame ? [...this.parentElement!.children].indexOf(this) : 0;
      return (frame ? new DOMRect(20 + at * 100, 200, 80, 130) : new DOMRect(50, 40, 320, 520)) as DOMRect;
    });
    renderPicker();
    open();
    flip(1);
    const fly = document.querySelector('.pick-card')!.parentElement!;
    // Its middle at 160, 265, the turned card's at 210, 300, and a quarter of its width.
    expect(fly.style.getPropertyValue('--fly-x')).toBe('-50px');
    expect(fly.style.getPropertyValue('--fly-y')).toBe('-35px');
    expect(fly.style.getPropertyValue('--fly-scale')).toBe('0.25');
    expect(fly.style.getPropertyValue('--turn')).toBe('1deg');
    const fallen = [...document.querySelectorAll<HTMLElement>('.fixed.pointer-events-none')].filter(
      (el) => el.tagName === 'IMG',
    );
    expect(fallen.map((el) => el.style.left)).toEqual(['20px', '220px', '320px', '420px']);
    expect(fallen[0]!.style).toMatchObject({ top: '200px', width: '80px', height: '130px', animationDelay: '0.04s' });
    expect(fallen[2]!.style.animationDelay).toBe('0.14s');
    expect(fallen[1]!.style.getPropertyValue('--turn')).toBe('5deg');
    expect(fallen[1]!.style.getPropertyValue('--fall-x')).toBe('90px');
    rect.mockRestore();
  });

  it('seats a solo game as "1 player", and keeps the place of a picture it lacks', () => {
    renderPicker({ url: '/?p=1&q=Klondike' });
    open();
    flip();
    expect(picked()).toBe('Klondike Solitaire');
    expect(screen.getByText('1 player')).toBeInTheDocument();
    close();
    renderPicker({ collection: [{ ...plain[0]!, img: undefined }] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick for us' })[1]!);
    flip();
    expect(document.querySelector('.pick-card img')).toBeNull();
  });

  it('says how it fits the filters', () => {
    renderPicker({ url: '/?p=4&d=15' });
    open();
    expect(status()).toMatch(/^\d dealt from \d+ games that fit 4 players, up to 15 min$/);
    flip();
    expect(screen.getByText(/^Fits 4 players, up to 15 min, one of \d+ games$/)).toBeInTheDocument();
  });

  it('lands a deck on the game the search named, and opens that game’s own rulebook', () => {
    renderPicker({ url: '/?q=Euchre' });
    open();
    flip();
    expect(dialog()).toHaveAccessibleName('Tonight, play — Euchre');
    expect(screen.getByText('Played with the Card Deck')).toBeInTheDocument();
    expect(screen.getByText('The only match')).toBeInTheDocument();
    press('View rules');
    expect(screen.getByText('rules page card-deck/euchre')).toHaveAttribute('data-from-list', 'true');
  });

  it('names an add-on with its game', () => {
    const addon = SHELF.find((g) => g.slug === 'catan')!.subgames!.find((s) => s.kind === 'expansion')!;
    renderPicker({ url: `/?q=${encodeURIComponent(addon.name)}` });
    open();
    flip();
    expect(dialog()).toHaveAccessibleName(`Tonight, play — Catan with the ${addon.name}`);
    expect(within(dialog()).getByRole('heading', { name: 'Catan' })).toBeInTheDocument();
    expect(screen.getByText(`with the ${addon.name}`)).toBeInTheDocument();
  });

  it('searches the web for the rules of a game with no rulebook', () => {
    const bare = { ...SHELF[0]!, rules: undefined, moreRules: undefined, subgames: undefined };
    renderPicker({ collection: [bare] });
    open();
    flip();
    expect(screen.queryByRole('button', { name: 'View rules' })).toBeNull();
    const link = screen.getByRole('link', { name: 'View rules' });
    expect(link).toHaveAttribute('href', rulesURL(bare.name));
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('no repeats', () => {
  it('leaves out the games turned over until every one has been, then only the last', () => {
    const pool = plain.slice(0, 3);
    renderPicker({ collection: pool });
    open();
    const names: string[] = [];
    const dealt: number[] = [];
    for (let i = 0; i < 4; i++) {
      dealt.push(cards().length);
      flip();
      names.push(picked());
      press('Deal again');
    }
    expect(names).toEqual([pool[0]!.name, pool[1]!.name, pool[2]!.name, pool[0]!.name]);
    expect(dealt).toEqual([3, 2, 1, 2]);
    expect(status()).toBe('1 dealt from 3 games');
  });

  it('remembers them after closing, and doesn’t count a card left face down', () => {
    renderPicker({ collection: plain.slice(0, 3) });
    open();
    press('Deal again');
    expect(cards()).toHaveLength(3);
    flip();
    close();
    open();
    expect(cards()).toHaveLength(2);
  });

  it('offers the only game again and again', () => {
    renderPicker({ collection: plain.slice(0, 1) });
    open();
    for (let i = 0; i < 3; i++) {
      flip();
      expect(picked()).toBe(plain[0]!.name);
      press('Deal again');
    }
  });
});

describe('the players and time in the draw', () => {
  const chip = (name: string) => within(dialog()).getByRole('button', { name });
  const url = () => screen.getByTestId('url').textContent;

  it('are the site’s own filters, dealing again as they change', () => {
    renderPicker({ url: '/?q=ca' });
    open();
    const before = cards()[0];
    expect(chip('Any number of players')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Any length')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(chip('4 players'));
    expect(url()).toMatch(/p=4/);
    expect(url()).toMatch(/q=ca/);
    expect(cards()[0]).not.toBe(before);
    expect(chip('4 players')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Any number of players')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip('Up to 30 min'));
    expect(status()).toMatch(/that fit 4 players, up to 30 min$/);
    expect(chip('Up to 30 min')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Any length')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('Up to 15 min')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip('Any number of players'));
    fireEvent.click(chip('Any length'));
    expect(url()).toBe('?q=ca');
  });

  it('take the place of a count or time named in the search', () => {
    renderPicker({ url: '/?q=for+3+players+30+min' });
    open();
    expect(chip('3 players')).toHaveAttribute('aria-pressed', 'true');
    // Exactly 30 minutes, which is none of the chips.
    for (const name of ['Any length', 'Up to 30 min']) expect(chip(name)).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip('4 players'));
    expect(new URLSearchParams(url()!).get('q')).toBe('30 min');
    fireEvent.click(chip('Any length'));
    expect(url()).toBe('?p=4');
  });

  it('show a count that has no chip of its own while it’s on, in its order', () => {
    renderPicker({ url: '/?p=1' });
    open();
    const names = () =>
      within(screen.getByRole('group', { name: 'Players' }))
        .getAllByRole('button')
        .map((b) => b.textContent);
    expect(names()).toEqual(['Any', '1', '2', '3', '4', '5', '6', '7', '8']);
    fireEvent.click(chip('2 players'));
    expect(names()).toEqual(['Any', '2', '3', '4', '5', '6', '7', '8']);
  });

  it('say so when no game fits, and closing then hands the focus to the list', () => {
    const solo = { ...plain[0]!, min: 2, max: 2 };
    renderPicker({ collection: [solo] });
    open();
    fireEvent.click(chip('8 players'));
    expect(within(dialog()).getByRole('status')).toHaveClass('mt-10');
    expect(status()).toBe('No games fit 8 players');
    expect(cards()).toHaveLength(0);
    expect(screen.queryByRole('group', { name: 'Face-down cards' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Deal again' })).toBeDisabled();
    close();
    // At once: a frame later, focus would have been on the page meanwhile.
    expect(screen.getByRole('heading', { name: 'Our Collection' })).toHaveFocus();
  });
});

describe('the dialog', () => {
  it('closes with ✕ or Escape, and the button has the focus again', () => {
    renderPicker();
    for (const shut of [close, () => key({ key: 'Escape' })]) {
      open();
      flip();
      shut();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger()).toHaveFocus();
    }
  });

  it('opens face down again after a card was turned over', () => {
    renderPicker();
    open();
    flip();
    close();
    open();
    expect(cards()).toHaveLength(5);
  });

  it('takes the focus as it opens and as a stage goes, from its top, and keeps Tab inside', () => {
    renderPicker();
    open();
    expect(dialog()).toHaveAttribute('tabindex', '-1');
    expect(dialog()).toHaveFocus();
    dialog().scrollTop = 80;
    const focus = vi.spyOn(dialog(), 'focus');
    cards()[2]!.focus();
    flip(2);
    expect(dialog()).toHaveFocus();
    expect(dialog().scrollTop).toBe(0);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    key({ key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    key({ key: 'Tab' });
    expect(screen.getByRole('button', { name: 'View rules' })).toHaveFocus();
    press('Deal again');
    expect(dialog()).toHaveFocus();
  });

  it('pins the page while open, and puts the list back before leaving for the rules', () => {
    const scrolledOn: string[] = [];
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(window.innerWidth);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      scrolledOn.push(screen.queryByText(/^rules page/) ? 'rules' : 'list');
    });
    Object.defineProperty(window, 'scrollY', { value: 420, configurable: true });
    renderPicker();
    open();
    expect(document.body.style).toMatchObject({ position: 'fixed', top: '-420px', width: '100%' });
    flip();
    expect(document.body.style.position).toBe('fixed');
    press('View rules');
    // The router saves the list's offset as it leaves, so it is restored before.
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 420, behavior: 'instant' });
    expect(scrolledOn).toEqual(['list']);
    expect(screen.getByText(/^rules page/)).toBeInTheDocument();
    expect(document.body.style.position).toBe('');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('brings the list’s top back into view once closed if its filters changed', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -300, 10, 10));
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });
    renderPicker();
    open();
    scrollTo.mockClear();
    close();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    open();
    fireEvent.click(within(dialog()).getByRole('button', { name: '2 players' }));
    scrollTo.mockClear();
    close();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 600, behavior: 'instant' });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});

describe('Favor games we haven’t played lately', () => {
  const [game] = plain;
  const play = (game: Game, playedOn: string, part = '') => ({
    id: `${game.slug}-${playedOn}`,
    gameId: game.slug,
    part,
    playedOn,
  });
  const favor = () => screen.getByRole('switch', { name: "Favor games we haven't played lately" });
  const settled = (handlers: Handlers) => {
    const spy = stubGraphql(handlers);
    return { spy, asked: () => operations(spy).map((o) => o.operationName) };
  };

  it('is the owner’s: a visitor has no switch, no last played, and asks for nothing', () => {
    const { asked } = settled({ LastPlays: () => ({ plays: [] }) });
    renderPicker();
    open();
    expect(screen.queryByRole('switch')).toBeNull();
    flip();
    expect(screen.queryByText(/^Last played|^No plays logged/)).toBeNull();
    expect(document.querySelector('.pick-card .text-award-fg')).toBeNull();
    expect(asked()).toEqual([]);
  });

  it('is on at first, and asks for the last plays only as the draw opens', async () => {
    const { asked } = settled({ LastPlays: () => ({ plays: [] }) });
    renderPicker({ admin: true });
    expect(asked()).toEqual([]);
    open();
    expect(favor()).toBeChecked();
    expect(favor()).toHaveAccessibleDescription('The longer a game has waited, the better its odds.');
    await waitFor(() => expect(asked()).toEqual(['LastPlays']));
    flip();
    expect(await screen.findByText('No plays logged yet')).toBeInTheDocument();
    press('Deal again');
    expect(asked()).toEqual(['LastPlays']);
  });

  it('weighs the cards already dealt once the plays are in, and not when it’s off', async () => {
    // Every roll lands half way through the pile. With six alike, that is the fourth. Then it's the
    // first, which alone was never logged and so has nearly all of the pile.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const pool = plain.slice(0, 6);
    let answer: (plays: unknown) => void = () => {};
    settled({ LastPlays: () => new Promise((resolve) => (answer = (plays) => resolve({ plays }))) });
    const real = playsApi.loadLastPlays;
    let loading: ReturnType<typeof real> | undefined;
    vi.spyOn(playsApi, 'loadLastPlays').mockImplementation((signal) => (loading = real(signal)));
    renderPicker({ admin: true, collection: pool });
    open();
    const [before] = cards();
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    // A face-down card shows nothing of the answer, so wait on the load the draw itself awaits.
    await act(async () => {
      answer(pool.slice(1).map((g) => play(g, '2026-12-27')));
      await loading;
    });
    // The same card lies there: only what's on it has changed.
    expect(cards()[0]).toBe(before);
    fireEvent.click(favor());
    expect(favor()).not.toBeChecked();
    expect(cards()[0]).not.toBe(before);
    fireEvent.click(favor());
    expect(favor()).toBeChecked();
    flip(0);
    expect(picked()).toBe(pool[0]!.name);
    close();
    open();
    fireEvent.click(favor());
    flip(0);
    // Five left now, all alike: the third.
    expect(picked()).toBe(pool[3]!.name);
  });

  it('says when the card turned over was last played, plays not sent yet included', async () => {
    settled({ LastPlays: () => ({ plays: [play(game!, '2026-08-27')] }) });
    const first = renderPicker({ admin: true, collection: [game!] });
    open();
    flip();
    expect(await screen.findByText('Last played 4 months ago')).toBeInTheDocument();
    first.unmount();
    const unsent = { kind: 'log', play: { ...play(game!, '2026-12-26'), id: 'new', players: [] } };
    renderPicker({ admin: true, collection: [game!], log: { pending: [unsent] } });
    open();
    flip();
    expect(await screen.findByText('Last played yesterday')).toBeInTheDocument();
  });

  it('goes by the deck’s own game for a game played with a deck', async () => {
    const deck = SHELF.find((g) => g.slug === 'card-deck')!;
    settled({ LastPlays: () => ({ plays: [play(deck, '2026-12-27', 'hearts'), play(deck, '2026-12-26', 'euchre')] }) });
    renderPicker({ admin: true, url: '/?q=Euchre' });
    open();
    flip();
    expect(await screen.findByText('Last played yesterday')).toBeInTheDocument();
  });

  it('still draws when the log doesn’t load, saying the odds are even', async () => {
    settled({ LastPlays: () => gqlError('Down', 'INTERNAL_SERVER_ERROR', 500) });
    renderPicker({ admin: true });
    open();
    expect(await screen.findByText("The play log didn't load, so every game has the same odds.")).toBeInTheDocument();
    flip();
    expect(picked()).not.toBe('');
    expect(screen.queryByText(/^Last played|^No plays logged/)).toBeNull();
  });
});
