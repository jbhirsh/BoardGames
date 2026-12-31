import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useParams, type Location } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import * as tableSound from '../client/tableSound';
import { fakeSpinClock, run, skipFrames } from './helpers/spinClock';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// Pick for us: the sheet and its three ways. Math.random is pinned to 0 unless a test says otherwise.
// Each card is then the first game left, put before the ones dealt. So the last is the list's first
// game, and a spin, which lands on the hand's first, takes 8 seconds.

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
const tap = () => fireEvent.click(trigger());
const way = (name: string) => press(name);
/** Opens the sheet and picks a way, by default the fortune cards. */
const open = (name = 'Fortune cards') => {
  tap();
  way(name);
};
const cards = () => screen.queryAllByRole('button', { name: /^Flip card \d of \d$/ });
/** Turns over a card, by default the last: the first game of the list. */
const flip = (at = cards().length - 1) => fireEvent.click(cards()[at]);
const close = () => press('Close');
const dialog = () => screen.getByRole('dialog');
const picked = () => dialog().getAttribute('aria-label')!.replace('Tonight, play — ', '');
const status = () => within(dialog()).getByRole('status').textContent;
const liveRegion = () => document.querySelector('[aria-live="polite"][aria-atomic="true"]')!.textContent;
const key = (init: KeyboardEventInit) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', init)));

// The spins load apart. Drawn once here, so each test finds them in.
beforeAll(async () => {
  renderPicker();
  open('Spotlight');
  await act(() => import('../components/SpinStage'));
  cleanup();
  localStorage.clear();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27, 20));
  localStorage.clear();
  vi.spyOn(tableSound, 'unlockSound').mockReturnValue(true);
  vi.spyOn(tableSound, 'tapFanfare').mockImplementation(() => undefined);
  vi.spyOn(tableSound, 'playFanfare').mockImplementation(() => undefined);
  vi.spyOn(tableSound, 'playDeal').mockImplementation(() => undefined);
  vi.spyOn(tableSound, 'playChosen').mockImplementation(() => undefined);
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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

describe('the sheet', () => {
  it('says how many games it picks from, offers the three ways, and closes back to the button', () => {
    renderPicker({ url: '/?p=4' });
    trigger().focus();
    tap();
    const sheet = screen.getByRole('dialog', { name: 'Pick for us' });
    expect(within(sheet).getByText(/^\d+ games fit 4 players$/)).toBeInTheDocument();
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['', 'Spotlight', 'Slot machine', 'Fortune cards']);
    press('Close Pick for us');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('unlocks the sound in the tap on a way that spins', () => {
    renderPicker();
    tap();
    expect(tableSound.unlockSound).not.toHaveBeenCalled();
    way('Fortune cards');
    expect(tableSound.unlockSound).toHaveBeenCalledTimes(1);
    close();
    open('Spotlight');
    expect(tableSound.unlockSound).toHaveBeenCalledTimes(2);
  });

  it('sounds each deal, and the card chosen', () => {
    renderPicker();
    open();
    expect(tableSound.playDeal).toHaveBeenCalledExactlyOnceWith(5, false);
    press('Deal again');
    expect(tableSound.playDeal).toHaveBeenCalledTimes(2);
    fireEvent.click(cards()[0]);
    expect(tableSound.playChosen).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('wakes the sound on Deal again and on the card tapped', () => {
    renderPicker();
    open();
    vi.mocked(tableSound.unlockSound).mockClear();
    press('Deal again');
    expect(tableSound.unlockSound).toHaveBeenCalledTimes(1);
    fireEvent.click(cards()[0]);
    expect(tableSound.unlockSound).toHaveBeenCalledTimes(2);
  });

  it('asks for no audio to deal again with the sound off', () => {
    localStorage.setItem('gameroom:spin-sound', 'false');
    renderPicker();
    open();
    press('Deal again');
    fireEvent.click(cards()[0]);
    expect(tableSound.unlockSound).not.toHaveBeenCalled();
  });

  it('keeps the cards quiet with the sound off, and switching it on deals nothing again', () => {
    localStorage.setItem('gameroom:spin-sound', 'false');
    renderPicker();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    expect(tableSound.playDeal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sound' }));
    fireEvent.click(cards()[0]);
    expect(tableSound.playChosen).not.toHaveBeenCalled();
  });

  it('asks for no audio with the sound off', () => {
    localStorage.setItem('gameroom:spin-sound', 'false');
    renderPicker();
    open('Spotlight');
    expect(tableSound.unlockSound).not.toHaveBeenCalled();
  });

  it('closes without dealing where no game matches by the time a way is tapped', () => {
    renderPicker();
    for (const name of ['Spotlight', 'Slot machine', 'Fortune cards']) {
      fireEvent.change(screen.getByPlaceholderText('Search games...'), { target: { value: '' } });
      tap();
      fireEvent.change(screen.getByPlaceholderText('Search games...'), { target: { value: '__no_such_game__' } });
      way(name);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  });
});

describe('the fortune cards', () => {
  it('deals five cards face down, naming no game, with no pickers', () => {
    renderPicker();
    open();
    expect(dialog()).toHaveAccessibleName('Fortune cards');
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual([1, 2, 3, 4, 5].map((n) => `Flip card ${n} of 5`));
    expect(status()).toBe(`5 dealt from ${SHELF.length} games`);
    expect(within(dialog()).queryByRole('group', { name: 'Players' })).toBeNull();
    expect(within(dialog()).getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'View rules' })).toBeNull();
    expect(liveRegion()).toBe('');
  });

  it('deals fewer from a short list, four of them two by two', () => {
    const four = renderPicker({ collection: plain.slice(0, 4) });
    open();
    expect(cards()).toHaveLength(4);
    expect(screen.getByRole('group', { name: 'Face-down cards' }).className).toContain('*2+14px');
    four.unmount();
    renderPicker({ collection: plain.slice(0, 3) });
    open();
    expect(cards()).toHaveLength(3);
    expect(screen.getByRole('group', { name: 'Face-down cards' }).className).toContain('*3+28px');
  });

  it('deals the cards in one after another, and afresh on Deal again', () => {
    renderPicker();
    open();
    const first = cards();
    expect(first.map((c) => c.style.getPropertyValue('--turn'))).toEqual(['-5deg', '1deg', '5deg', '-3deg', '4deg']);
    expect(first.map((c) => c.style.animationDelay)).toEqual(['0s', '0.11s', '0.22s', '0.33s', '0.44s']);
    expect((first[1].lastElementChild as HTMLElement).style.animationDelay).toBe('1.42s');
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
    expect(picked()).toBe(game.name);
    expect(within(dialog()).getByRole('heading', { name: game.name })).toBeInTheDocument();
    expect(screen.getByText(game.short)).toBeInTheDocument();
    expect(screen.getByText(`${game.players} players`)).toBeInTheDocument();
    expect(screen.getByText(game.dur)).toBeInTheDocument();
    expect(screen.getByText(`One of ${plain.length} games`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View rules' })).toBeInTheDocument();
    expect(liveRegion()).toBe(`Tonight, play — ${game.name}`);
    expect(cards()).toHaveLength(0);
    close();
    expect(liveRegion()).toBe('');
  });

  it('is the card tapped, not another', () => {
    renderPicker({ collection: plain });
    open();
    flip(0);
    expect(picked()).toBe(plain[4].name);
  });

  it('flies from where it lay, while the others fall from where they lay', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const frame = this.parentElement?.getAttribute('aria-label') === 'Face-down cards';
      const at = frame ? [...this.parentElement.children].indexOf(this) : 0;
      return frame ? new DOMRect(20 + at * 100, 200, 80, 130) : new DOMRect(50, 40, 320, 520);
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
    expect(fallen[0].style).toMatchObject({ top: '200px', width: '80px', height: '130px', animationDelay: '0.04s' });
    expect(fallen[2].style.animationDelay).toBe('0.14s');
    expect(fallen[1].style.getPropertyValue('--turn')).toBe('5deg');
    expect(fallen[1].style.getPropertyValue('--fall-x')).toBe('90px');
    rect.mockRestore();
  });

  it('seats a solo game as "1 player", and keeps the place of a picture it lacks', () => {
    renderPicker({ url: '/?p=1&q=Klondike' });
    open();
    flip();
    expect(picked()).toBe('Klondike Solitaire');
    expect(screen.getByText('1 player')).toBeInTheDocument();
    close();
    renderPicker({ collection: [{ ...plain[0], img: undefined }] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Pick for us' })[1]);
    way('Fortune cards');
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
    const bare = { ...SHELF[0], rules: undefined, moreRules: undefined, subgames: undefined };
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
    expect(names).toEqual([pool[0].name, pool[1].name, pool[2].name, pool[0].name]);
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
      expect(picked()).toBe(plain[0].name);
      press('Deal again');
    }
  });
});

const slot = () => document.querySelector('[data-lint-name="Wheel"]');
const tiles = () => [...document.querySelector('[data-lint-name="Games"]')!.children];
const button = (name: string) => within(dialog()).getByRole('button', { name });

describe('the spins', () => {
  beforeEach(fakeSpinClock);

  it('runs the spotlight at once, on 15 games at most, and lands on the gold card', () => {
    renderPicker({ collection: plain });
    open('Spotlight');
    expect(dialog()).toHaveAccessibleName('Spotlight');
    expect(tiles()).toHaveLength(15);
    expect(status()).toBe(`15 of ${plain.length} games, picked at random`);
    expect(button('Stop')).toBeInTheDocument();
    run(7900);
    expect(liveRegion()).toBe('');
    run(100);
    expect(picked()).not.toBe('');
    expect(liveRegion()).toBe(`Tonight, play — ${picked()}`);
    expect(dialog()).toHaveFocus();
    // Only where the sound is awake, so it never waits for a later tap.
    expect(tableSound.playFanfare).toHaveBeenCalledTimes(1);
    expect(tableSound.tapFanfare).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Spin again' })).toBeInTheDocument();
    press('Spin again');
    expect(dialog()).toHaveAccessibleName('Spotlight');
    expect(button('Stop')).toBeInTheDocument();
  });

  it('shows every game of a short list, saying how many it picks from', () => {
    renderPicker({ collection: plain.slice(0, 6) });
    open('Spotlight');
    expect(tiles()).toHaveLength(6);
    expect(status()).toBe('6 games to pick from');
  });

  it('keeps the slot machine at rest until Spin, then offers Stop', () => {
    skipFrames();
    renderPicker({ collection: plain });
    open('Slot machine');
    expect(dialog()).toHaveAccessibleName('Slot machine');
    expect(slot()).not.toBeNull();
    expect(status()).toBe(`${plain.length} games to pick from`);
    run(20_000);
    expect(liveRegion()).toBe('');
    vi.mocked(tableSound.unlockSound).mockClear();
    const spin = button('Spin');
    spin.focus();
    fireEvent.click(spin);
    expect(tableSound.unlockSound).toHaveBeenCalledTimes(1);
    expect(spin).toHaveTextContent('Stop');
    expect(spin).toHaveFocus();
    run(8000);
    expect(picked()).toBe(plain[0].name);
    press('Spin again');
    expect(button('Spin')).toBeInTheDocument();
  });

  it('brakes on Stop, which keeps the focus and does nothing more', () => {
    renderPicker({ collection: plain });
    open('Spotlight');
    run(1000);
    const stop = button('Stop');
    stop.focus();
    fireEvent.click(stop);
    expect(stop).toHaveTextContent('Stopping…');
    expect(stop).toHaveAttribute('aria-disabled', 'true');
    expect(stop).toBeEnabled();
    expect(stop).toHaveFocus();
    fireEvent.click(stop);
    run(2300);
    expect(picked()).not.toBe('');
  });

  it('brakes the slot machine too', () => {
    skipFrames();
    renderPicker({ collection: plain });
    open('Slot machine');
    fireEvent.click(button('Spin'));
    run(1000);
    press('Stop');
    run(4100);
    expect(picked()).toBe(plain[0].name);
  });

  it('goes straight to the card with less motion asked for, with its fanfare', () => {
    stubMatchMedia((query) => query.includes('reduced-motion'));
    renderPicker();
    open('Spotlight');
    run(1);
    expect(picked()).not.toBe('');
    expect(tableSound.tapFanfare).toHaveBeenCalledTimes(1);
  });

  it('remembers the sound turned off, and then plays no fanfare', () => {
    skipFrames();
    const first = renderPicker();
    open('Slot machine');
    expect(button('Sound')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('Sound'));
    expect(button('Sound')).toHaveAttribute('aria-pressed', 'false');
    vi.mocked(tableSound.unlockSound).mockClear();
    fireEvent.click(button('Spin'));
    expect(tableSound.unlockSound).not.toHaveBeenCalled();
    run(8000);
    expect(tableSound.playFanfare).not.toHaveBeenCalled();
    first.unmount();
    renderPicker();
    open('Spotlight');
    expect(button('Sound')).toHaveAttribute('aria-pressed', 'false');
  });

  it('leaves nothing running once closed mid-spin', () => {
    renderPicker();
    for (const name of ['Spotlight', 'Slot machine']) {
      open(name);
      if (name === 'Slot machine') fireEvent.click(button('Spin'));
      run(1000);
      close();
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(tableSound.playFanfare).not.toHaveBeenCalled();
    expect(liveRegion()).toBe('');
  });

  it('counts the games left once some have been offered, and skips the spin for the last', () => {
    skipFrames();
    const pool = plain.slice(0, 3);
    renderPicker({ collection: pool });
    open('Slot machine');
    expect(status()).toBe('3 games to pick from');
    fireEvent.click(button('Spin'));
    run(8000);
    close();
    open('Spotlight');
    expect(status()).toBe('2 of 3 games left');
    run(8000);
    close();
    open('Spotlight');
    run(1);
    expect(picked()).not.toBe('');
    expect(tableSound.tapFanfare).toHaveBeenCalledTimes(1);
  });

  it('counts what’s left on the slot machine too, and goes straight from Spin to the last game', () => {
    const pool = plain.slice(0, 2);
    renderPicker({ collection: pool });
    open('Spotlight');
    run(8000);
    close();
    open('Slot machine');
    expect(status()).toBe('1 of 2 games left');
    fireEvent.click(button('Spin'));
    run(1);
    expect(picked()).not.toBe('');
  });

  it('shares one list of games already offered between the ways', () => {
    skipFrames();
    const pool = plain.slice(0, 3);
    renderPicker({ collection: pool });
    open('Slot machine');
    fireEvent.click(button('Spin'));
    run(8000);
    const first = picked();
    close();
    open('Spotlight');
    expect(tiles()).toHaveLength(2);
    run(8000);
    expect(picked()).not.toBe(first);
    close();
    open();
    expect(cards()).toHaveLength(1);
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
    cards()[2].focus();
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
    // The sheet let go of the page before the draw pinned it.
    scrollTo.mockClear();
    scrolledOn.length = 0;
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

  it('is on at first in the sheet, and asks for the last plays as the sheet opens', async () => {
    const { asked } = settled({ LastPlays: () => ({ plays: [] }) });
    renderPicker({ admin: true });
    expect(asked()).toEqual([]);
    tap();
    expect(favor()).toBeChecked();
    expect(favor()).toHaveAccessibleDescription('The longer a game has waited, the better its odds.');
    await waitFor(() => expect(asked()).toEqual(['LastPlays']));
    way('Fortune cards');
    expect(await screen.findByRole('button', { name: 'Flip card 5 of 5' })).toBeInTheDocument();
    flip();
    expect(await screen.findByText('No plays logged yet')).toBeInTheDocument();
    press('Deal again');
    expect(asked()).toEqual(['LastPlays']);
  });

  // Every roll lands half way through the pile. With six alike, that is the fourth. Then it's the
  // first, which alone was never logged and so has nearly all of the pile.
  const held = () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const pool = plain.slice(0, 6);
    let answer = () => {};
    settled({
      LastPlays: () =>
        new Promise((resolve) => (answer = () => resolve({ plays: pool.slice(1).map((g) => play(g, '2026-12-27')) }))),
    });
    const real = playsApi.loadLastPlays;
    let loading: ReturnType<typeof real> | undefined;
    vi.spyOn(playsApi, 'loadLastPlays').mockImplementation((signal) => (loading = real(signal)));
    const arrive = async () => {
      await act(async () => {
        answer();
        await loading;
      });
    };
    return { pool, arrive };
  };

  it('waits a second at most for the plays once a way is tapped, then goes without them', () => {
    vi.useFakeTimers();
    const { pool } = held();
    renderPicker({ admin: true, collection: pool });
    open();
    way('Spotlight');
    run(999);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Pick for us');
    run(1);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Fortune cards');
  });

  it('goes as soon as the plays are in, weighing the draw by them', async () => {
    const { pool, arrive } = held();
    renderPicker({ admin: true, collection: pool });
    open();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Pick for us');
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await arrive();
    await waitFor(() => expect(dialog()).toHaveAccessibleName('Fortune cards'));
    flip(0);
    expect(picked()).toBe(pool[0].name);
  });

  it('drops the wait when the sheet closes', () => {
    vi.useFakeTimers();
    const { pool } = held();
    renderPicker({ admin: true, collection: pool });
    open();
    press('Close Pick for us');
    run(2000);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['Spotlight', true, 0],
    ['Spotlight', false, 1],
    ['Slot machine', true, 0],
    ['Slot machine', false, 1],
  ] as const)('draws the %s’s winner by the odds, with the switch %s', async (name, favored, winner) => {
    fakeSpinClock();
    skipFrames();
    const { pool, arrive } = held();
    const three = pool.slice(0, 3);
    renderPicker({ admin: true, collection: three });
    tap();
    if (!favored) fireEvent.click(favor());
    way(name);
    if (favored) await arrive();
    run(1);
    if (name === 'Slot machine') press('Spin');
    run(20_000);
    expect(picked()).toBe(three[winner].name);
  });

  it('keeps a spin’s winner when the plays come in late, and waits for none with the switch off', async () => {
    fakeSpinClock();
    const { pool, arrive } = held();
    renderPicker({ admin: true, collection: pool });
    open('Spotlight');
    run(1000);
    run(1000);
    await arrive();
    run(13_000);
    // Even odds, as it started: the fourth, not the one never logged.
    expect(picked()).toBe(pool[3].name);
    close();
    tap();
    fireEvent.click(favor());
    expect(favor()).not.toBeChecked();
    way('Fortune cards');
    expect(dialog()).toHaveAccessibleName('Fortune cards');
  });

  it('says when the card turned over was last played, plays not sent yet included', async () => {
    settled({ LastPlays: () => ({ plays: [play(game, '2026-08-27')] }) });
    const first = renderPicker({ admin: true, collection: [game] });
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    flip();
    expect(await screen.findByText('Last played 4 months ago')).toBeInTheDocument();
    first.unmount();
    const unsent = { kind: 'log', play: { ...play(game, '2026-12-26'), id: 'new', players: [] } };
    renderPicker({ admin: true, collection: [game], log: { pending: [unsent] } });
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    flip();
    expect(await screen.findByText('Last played yesterday')).toBeInTheDocument();
  });

  it('goes by the deck’s own game for a game played with a deck', async () => {
    const deck = SHELF.find((g) => g.slug === 'card-deck')!;
    settled({ LastPlays: () => ({ plays: [play(deck, '2026-12-27', 'hearts'), play(deck, '2026-12-26', 'euchre')] }) });
    renderPicker({ admin: true, url: '/?q=Euchre' });
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    flip();
    expect(await screen.findByText('Last played yesterday')).toBeInTheDocument();
  });

  it('still draws when the log doesn’t load, saying the odds are even', async () => {
    settled({ LastPlays: () => gqlError('Down', 'INTERNAL_SERVER_ERROR', 500) });
    renderPicker({ admin: true });
    tap();
    expect(await screen.findByText("The play log didn't load, so every game has the same odds.")).toBeInTheDocument();
    way('Fortune cards');
    flip();
    expect(picked()).not.toBe('');
    expect(screen.queryByText(/^Last played|^No plays logged/)).toBeNull();
  });
});

describe('what a spin is made of', () => {
  beforeEach(fakeSpinClock);
  const soundToggle = () => screen.getByRole('button', { name: /sound/i });

  it('names the slot machine’s games on its lines, and draws their covers on the sheet', () => {
    skipFrames();
    renderPicker({ collection: plain });
    tap();
    const covers = [...screen.getByRole('button', { name: 'Spotlight' }).querySelectorAll('img')];
    expect(covers.map((img) => img.getAttribute('src'))).toEqual(plain.slice(0, 9).map((g) => g.img));
    way('Slot machine');
    const names = [...slot()!.querySelectorAll('span.min-w-0')].map((line) => line.textContent);
    expect(names.every((name) => plain.some((g) => g.name === name))).toBe(true);
  });

  it('grows the card from a spin’s cover, and turns over a fortune card', () => {
    renderPicker({ collection: plain });
    open('Spotlight');
    run(8000);
    expect(dialog().querySelector('.motion-safe\\:animate-fortune-back')).toBeNull();
    const flying = dialog().querySelector<HTMLElement>('.motion-safe\\:animate-fortune-fly')!;
    expect(flying.style.getPropertyValue('--turn')).toBe('0deg');
    close();
    open();
    flip();
    expect(dialog().querySelector('.motion-safe\\:animate-fortune-back')).not.toBeNull();
  });

  it('wakes the sound as it is switched', () => {
    renderPicker({ collection: plain });
    open('Spotlight');
    vi.mocked(tableSound.unlockSound).mockClear();
    fireEvent.click(soundToggle());
    expect(tableSound.unlockSound).toHaveBeenCalledOnce();
  });

  it('takes anything but yes or no, saved for the sound, as yes', () => {
    localStorage.setItem('gameroom:spin-sound', JSON.stringify(0));
    renderPicker({ collection: plain });
    open('Spotlight');
    expect(tableSound.unlockSound).toHaveBeenCalled();
  });
});
