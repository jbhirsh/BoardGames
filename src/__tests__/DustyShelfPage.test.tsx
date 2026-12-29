import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DustyShelfPage from '../components/DustyShelfPage';
import type { ShownPlay } from '../utils/playLog';
import { DEPTH } from '../utils/shelfLayout';
import { buttonIn, buttonsIn } from './helpers/buttons';
import { SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { ownerPage, playOf } from './helpers/ownerPage';
import { fakeLog } from './helpers/padLog';
import { stubResizeObserver } from './helpers/stubResizeObserver';

// The owner's dusty shelf: the collection's boxes under the dust of how long since each was played.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 3, 17, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const slugs = ['uno', 'azul', 'catan', 'pandemic', 'mysterium', 'risk', 'suspicion', 'cranium'];
const GAMES = slugs.map((slug) => SHELF.find((g) => g.slug === slug)!);
/** One game at each depth of dust; Suspicion, Cranium and Risk have never been logged. */
const PLAYS = [
  playOf('2027-04-15', 'uno', ['Jess'], ['Jess']),
  playOf('2027-03-10', 'azul', ['Jess'], ['Jess']),
  playOf('2026-12-17', 'catan', ['Jess'], ['Jess']),
  playOf('2026-12-01', 'pandemic', ['Jess'], ['Jess']),
  playOf('2026-05-01', 'mysterium', ['Jess'], ['Jess']),
];
const stubPlays = (plays: ShownPlay[] = PLAYS) => stubGraphql({ Plays: () => ({ plays }) });
const show = (games = GAMES) => render(ownerPage(<DustyShelfPage />, { games: { collection: games } }));
const boxes = () => buttonsIn(document, /\.$/);
const box = (name: string) => buttonIn(document, (label) => label.startsWith(`${name}. `));
const plates = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('the dusty shelf', () => {
  it('draws a box the same way each time', async () => {
    stubPlays();
    const { container } = show(GAMES.slice(0, 2));
    await screen.findByText(/^2 games/);
    expect(container.querySelector('div.relative.mt-4')).toMatchSnapshot();
  });

  it('stands every game on the shelf, dustiest first, with how long since its last play', async () => {
    stubPlays();
    show();
    expect(await screen.findByLabelText('Uno. Last played 2 days ago.')).toBeInTheDocument();
    expect(boxes().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Cranium. Never logged.',
      'Risk. Never logged.',
      'Suspicion. Never logged.',
      'Mysterium. Last played 11 months ago.',
      'Pandemic. Last played 4 months ago.',
      'Catan. Last played 4 months ago.',
      'Azul. Last played 1 month ago.',
      'Uno. Last played 2 days ago.',
    ]);
    expect(plates()).toEqual([
      'Never logged',
      '11 months ago',
      '4 months ago',
      '1 month ago',
      'Played in the last month',
    ]);
    expect(
      screen.getByText('8 games: 1 played in the last month, 3 never logged. Only you can see this page.'),
    ).toBeInTheDocument();
    expect(document.title).toBe('The dusty shelf · The Game Room');
    // Games on their way aren't on it.
    expect(screen.queryByRole('button', { name: /^Arkham/ })).toBeNull();
  });

  it('draws the dust, the cobwebs and the gleam by how long it has been', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    const look = (name: string) => {
      const b = box(name);
      const count = (d: string | null) => (d?.match(/M/g) ?? []).length;
      const dots = [...b.querySelectorAll('svg.stroke-\\(--shelf-speck\\) > path')];
      return {
        film: b
          .querySelector<HTMLElement>('[style*="linear-gradient"]')
          ?.style.background.match(/, ([\d.]+)\) 34%/)?.[1],
        colour: b.querySelector('img')!.style.filter,
        specks: dots.slice(0, 2).map((p) => count(p.getAttribute('d'))),
        smile: dots.length === 3,
        pile: /opacity-\d+/.exec(b.querySelector('svg.fill-\\(--shelf-dust\\)')?.getAttribute('class') ?? '')?.[0],
        webs: b.querySelectorAll('g.stroke-\\(--shelf-box-web\\)').length,
        gleam: b.querySelector('.animate-twinkle') !== null,
      };
    };
    expect(look('Uno')).toEqual({
      film: undefined,
      colour: 'saturate(1.08)',
      specks: [],
      smile: false,
      pile: undefined,
      webs: 0,
      gleam: true,
    });
    expect(look('Azul')).toEqual({
      film: '0.12',
      colour: 'saturate(0.96)',
      specks: [16, 3],
      smile: false,
      pile: 'opacity-50',
      webs: 0,
      gleam: false,
    });
    expect(look('Catan')).toEqual({
      film: '0.3',
      colour: 'saturate(0.8)',
      specks: [42, 8],
      smile: false,
      pile: 'opacity-80',
      webs: 0,
      gleam: false,
    });
    expect(look('Mysterium')).toEqual({
      film: '0.44',
      colour: 'saturate(0.66)',
      specks: [74, 15],
      smile: false,
      pile: 'opacity-90',
      webs: 1,
      gleam: false,
    });
    expect(look('Cranium')).toEqual({
      film: '0.54',
      colour: 'saturate(0.55)',
      specks: [104, 22],
      smile: false,
      pile: 'opacity-95',
      webs: 2,
      gleam: false,
    });
    expect(look('Risk').smile).toBe(true);
    expect(look('Suspicion').smile).toBe(false);
  });

  it('hangs cobwebs and a spider in the dustiest bays, and lights a candle in others', async () => {
    stubPlays([
      playOf('2027-04-15', 'uno', ['Jess']),
      ...['mysterium', 'azul', 'risk', 'catan', 'cranium'].map((slug) => playOf('2026-05-01', slug, ['Jess'])),
    ]);
    const { container } = show(SHELF);
    await screen.findByText(/never logged/);
    const bays = [
      ...container.querySelectorAll<HTMLElement>('.bg-\\(image\\:--shelf-post\\) > .bg-\\(image\\:--shelf-back\\)'),
    ];
    const webs = bays.map((bay) => bay.firstElementChild!.querySelectorAll('svg[viewBox="0 0 74 74"]').length);
    // A second web only where nothing was ever logged, on every other shelf.
    expect(webs).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 1, 1, 0]);
    const spiders = container.querySelectorAll<HTMLElement>('.animate-sway');
    expect(spiders).toHaveLength(1);
    // It hangs from the top of its bay.
    const bay = spiders[0].closest<HTMLElement>('[style*="height"].bg-\\(image\\:--shelf-back\\)')!;
    expect(parseFloat(spiders[0].style.height)).toBe(parseFloat(bay.style.height) - 5);
    expect(spiders[0]).toMatchSnapshot();
  });

  it('smears a face only in the first shelf’s dust, and only in a never-logged game’s', async () => {
    const never = SHELF.filter((g) => g.slug !== 'uno');
    stubPlays([]);
    const { unmount } = show(never);
    await screen.findByText(/never logged/);
    const smiles = () => document.querySelectorAll('.stroke-\\(--shelf-smear\\)').length;
    expect(plates().length).toBeGreaterThan(3);
    expect(smiles()).toBe(1);
    unmount();
    stubPlays(['uno', 'azul', 'catan'].map((slug) => playOf('2026-12-17', slug, ['Jess'])));
    show(GAMES.slice(0, 3));
    await screen.findByText(/^3 games/);
    expect(smiles()).toBe(0);
  });

  it('colours a box’s sides by its art, and webs it by its size', async () => {
    stubPlays();
    show(GAMES.map((g) => ({ ...g, imgEdge: '#123456' })));
    await screen.findByText(/^8 games/);
    const sides = [...box('Mysterium').querySelectorAll<HTMLElement>('.bg-\\(--shelf-brass-dark\\)')];
    expect(sides.map((s) => s.style.backgroundColor)).toEqual(['rgb(18, 52, 86)', 'rgb(18, 52, 86)']);
    const web = (name: string) => {
      const side = parseFloat(box(name).parentElement!.style.width) - DEPTH;
      const webs = [...box(name).querySelectorAll('.stroke-\\(--shelf-box-web\\) path')];
      // In px across the box's art, whose view is 100: a web is 74 before it's scaled.
      return webs.map((w) => Math.round((parseFloat(w.getAttribute('transform')!.slice(6)) * 74 * side) / 100) / side);
    };
    const [mysterium, ...none] = web('Mysterium');
    expect(mysterium).toBeCloseTo(0.34, 1);
    expect(none).toEqual([]);
    const [cranium, foot] = web('Cranium');
    expect(cranium).toBeCloseTo(0.42, 1);
    // The one at its foot is 34px on any box.
    const side = parseFloat(box('Cranium').parentElement!.style.width) - DEPTH;
    expect(Math.round(foot * side)).toBe(34);
  });

  it('stops watching the bookcase’s width once the page has gone', async () => {
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect = disconnect;
      },
    );
    stubPlays();
    const { unmount } = show();
    await screen.findByText(/^8 games/);
    expect(disconnect).not.toHaveBeenCalled();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('blows the dust off a tapped box and opens its card', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    // Chrome answers with a promise, which the card must not take for its cleanup.
    const scroll = vi.fn(() => Promise.resolve());
    Element.prototype.scrollIntoView = scroll;
    const mysterium = box('Mysterium');
    expect(mysterium).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.animate-dust-puff')).toBeNull();
    fireEvent.click(mysterium);
    expect(mysterium).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelectorAll('.animate-dust-puff')).toHaveLength(44);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
    expect(
      [...mysterium.querySelectorAll('.duration-800:not(img)')].map((d) => d.classList.contains('opacity-0')),
    ).toEqual([true, true]);
    expect(mysterium.querySelector('img')!.style.filter).toBe('saturate(1.08)');
    expect(mysterium.querySelector('.animate-twinkle')).not.toBeNull();
    expect(mysterium.style.rotate).toBe('');
    expect(mysterium).toHaveClass('scale-107');
    expect(mysterium.parentElement).toHaveClass('z-5');
    const other = box('Cranium');
    expect(other.querySelector('.duration-800.opacity-0')).toBeNull();
    expect(other).not.toHaveClass('scale-107');
    expect(other.parentElement).toHaveClass('z-1');

    const card = screen.getByRole('dialog', { name: 'Mysterium' });
    expect(card).toHaveFocus();
    expect(within(card).getByRole('heading', { name: 'Mysterium' })).toBeInTheDocument();
    expect(within(card).getByText('Last played 11 months ago')).toHaveClass('text-gold-text');
    expect(within(card).getByText('2–7 players')).toBeInTheDocument();
    expect(within(card).getByText('45 min')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Rules' })).toHaveAttribute('href', '/rules/mysterium');
    expect(within(card).getByText(/^The dust settles again/)).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: 'Close Mysterium' }));
    expect(screen.queryByRole('dialog', { name: 'Mysterium' })).toBeNull();
    expect(mysterium).toHaveFocus();
    expect(mysterium.querySelector('.duration-800.opacity-0')).toBeNull();
  });

  it('opens one card at a time, and a second tap closes it', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    fireEvent.click(box('Cranium'));
    expect(
      within(screen.getByRole('dialog', { name: 'Cranium' })).getByText(
        'No play since the log began in May 2026. Log one and the cobwebs stay away.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(box('Uno'));
    expect(screen.queryByRole('dialog', { name: 'Cranium' })).toBeNull();
    const card = screen.getByRole('dialog', { name: 'Uno' });
    expect(within(card).getByText('Last played 2 days ago')).toHaveClass('text-ok-fg');
    expect(within(card).getByText('No dust on this one. Keep it up.')).toBeInTheDocument();
    // Nothing to blow off a box played this week.
    expect(document.querySelector('.animate-dust-puff')).toBeNull();
    fireEvent.click(box('Uno'));
    expect(screen.queryByRole('dialog', { name: 'Uno' })).toBeNull();
  });

  it('closes the card on Escape, and gives the box the focus back', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    fireEvent.click(box('Uno'));
    fireEvent.keyDown(document, { key: 'a' });
    expect(screen.getByRole('dialog', { name: 'Uno' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box('Uno')).toHaveFocus();
  });

  it('marks one box for tonight, through a change of order', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    fireEvent.click(box('Azul'));
    const tonight = screen.getByRole('button', { name: 'Play it tonight' });
    expect(tonight).toHaveAttribute('aria-pressed', 'false');
    expect(tonight).toHaveClass('bg-blue-fill');
    expect(box('Azul').querySelector('.fill-blue-fill')).toBeNull();
    fireEvent.click(tonight);
    expect(screen.getByRole('button', { name: 'On for tonight' })).toHaveAttribute('aria-pressed', 'true');
    expect(box('Azul')).toHaveAccessibleName('Azul. Last played 1 month ago. On for tonight.');
    expect(box('Azul').querySelector('.fill-blue-fill')).not.toBeNull();
    expect(document.querySelectorAll('button .fill-blue-fill')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'A to Z' }));
    // The card closes as its box moves, but the mark stays.
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(box('Azul'));
    fireEvent.click(screen.getByRole('button', { name: 'On for tonight' }));
    expect(box('Azul')).toHaveAccessibleName('Azul. Last played 1 month ago.');
  });

  it('sorts by just played, or A to Z', async () => {
    stubPlays();
    show();
    await screen.findByText(/^8 games/);
    const sorts = within(screen.getByRole('group', { name: 'Sort the shelf' })).getAllByRole('button');
    expect(sorts.map((s) => s.textContent)).toEqual(['Dustiest first', 'Just played', 'A to Z']);
    fireEvent.click(sorts[1]);
    expect(sorts[1]).toHaveAttribute('aria-pressed', 'true');
    expect(plates()).toEqual([
      'Played in the last month',
      '1 month ago',
      '4 months ago',
      '11 months ago',
      'Never logged',
    ]);
    expect(boxes()[0]).toHaveAccessibleName(/^Uno/);
    fireEvent.click(sorts[2]);
    expect(boxes().map((b) => b.getAttribute('aria-label')!.split('.')[0])).toEqual([
      'Azul',
      'Catan',
      'Cranium',
      'Mysterium',
      'Pandemic',
      'Risk',
      'Suspicion',
      'Uno',
    ]);
    expect(plates().join()).toMatch(/^A to C/);
  });

  it('packs more on a shelf as the bookcase widens', async () => {
    const ro = stubResizeObserver();
    stubPlays([]);
    const { unmount } = show();
    await screen.findByText(/^8 games/);
    const shelves = () => plates().length;
    expect(shelves()).toBe(3);
    // The text can show before the bookcase starts watching its width, so this waits for that.
    await waitFor(() => act(() => ro.resize(1064.4)));
    expect(shelves()).toBe(1);
    const lefts = boxes().map((b) => parseFloat(b.parentElement!.style.left));
    expect(lefts[0]).toBe(9);
    for (const [i, b] of boxes().entries()) {
      const { left, width, height } = b.parentElement!.style;
      expect(width).toBe(height);
      expect(b.querySelector<HTMLElement>('.shadow-\\(--shadow-shelf-box\\)')!.style.width).toBe(
        `${parseFloat(width) - DEPTH}px`,
      );
      // Inside the posts, whatever the width.
      expect(parseFloat(left) + parseFloat(width)).toBeLessThanOrEqual(1064 - 28 - 7 + 0.1);
      if (i > 0) expect(parseFloat(left)).toBeGreaterThan(lefts[i - 1]);
    }
    // The dust blows inward, and the card points at its box.
    fireEvent.click(boxes()[0]);
    expect(document.querySelector('.animate-dust-puff')!.parentElement).not.toHaveClass('-scale-x-100');
    const arrow = () => parseFloat(screen.getByRole('dialog').querySelector<SVGElement>('svg')!.style.left);
    const width = (i: number) => parseFloat(boxes()[i].parentElement!.style.width) - DEPTH;
    expect(arrow()).toBe(width(0) / 2 - 12);
    fireEvent.click(boxes()[7]);
    expect(document.querySelector('.animate-dust-puff')!.parentElement).toHaveClass('-scale-x-100');
    expect(arrow()).toBeCloseTo(lefts[7] - 9 + width(7) / 2 - 12);
    unmount();
  });

  it('says the log is empty in a box’s card', async () => {
    stubPlays([]);
    show();
    await screen.findByText(/^8 games/);
    fireEvent.click(box('Azul'));
    expect(screen.getByText('Nothing is in the log yet. Log a play and the cobwebs stay away.')).toBeInTheDocument();
  });

  it('manages without art, a rulebook, a time or company', async () => {
    stubPlays([]);
    const bare = { ...GAMES[1], img: undefined, rules: undefined, moreRules: undefined, dur: '', players: '1' };
    show([bare]);
    await screen.findByText(/^1 game:/);
    expect(box('Azul').querySelector('img')).toBeNull();
    expect(box('Azul')).toHaveTextContent('Azul');
    fireEvent.click(box('Azul'));
    const card = screen.getByRole('dialog', { name: 'Azul' });
    expect(within(card).getByText('1 player')).toBeInTheDocument();
    expect(within(card).queryByRole('link')).toBeNull();
    expect(card.querySelectorAll('p svg')).toHaveLength(1);
  });

  it('counts a play the phone hasn’t sent yet', async () => {
    stubPlays();
    const pending = [{ kind: 'log' as const, play: playOf('2027-04-17', 'risk', ['Jess'], ['Jess']) }];
    render(ownerPage(<DustyShelfPage />, { games: { collection: GAMES }, log: { ...fakeLog(), pending, waiting: 1 } }));
    expect(await screen.findByRole('button', { name: 'Risk. Last played today.' })).toBeInTheDocument();
  });
});

describe('the page itself', () => {
  it('stands nothing on the shelf until the plays and the games have come', async () => {
    let fail = true;
    stubGraphql({
      Plays: () => (fail ? gqlError('The log is resting', 'INTERNAL_SERVER_ERROR', 500) : { plays: PLAYS }),
    });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('The log is resting');
    expect(screen.queryByRole('group', { name: 'Sort the shelf' })).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^8 games/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when the collection didn’t load, and asks again', async () => {
    stubPlays();
    const reload = vi.fn();
    render(ownerPage(<DustyShelfPage />, { games: { collection: [], collectionStatus: 'failed', reload } }));
    await act(async () => {});
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The collection didn't load. Check your connection and try again.",
    );
    expect(screen.queryByText(/never logged/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('is the not-found page for anyone but the owner, who asks for nothing', () => {
    const spy = stubPlays();
    render(ownerPage(<DustyShelfPage />, { admin: false }));
    expect(screen.getByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
    expect(operations(spy)).toEqual([]);
  });

  it('shows its header in grey while the session is asked', () => {
    stubPlays();
    const { container } = render(ownerPage(<DustyShelfPage />, { admin: false, loaded: false }));
    expect(container.querySelector('header')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.rules-box-art')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'This box is empty' })).toBeNull();
  });
});
