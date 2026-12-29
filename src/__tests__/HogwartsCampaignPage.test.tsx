import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CampaignLink from '../components/CampaignLink';
import HogwartsCampaignPage from '../components/HogwartsCampaignPage';
import { GAME_WINDOWS } from '../data/castleDrawing';
import type { PlayLog } from '../context/playLogValue';
import type { ShownPlay } from '../utils/playLog';
import type { LoggedPlay } from '../utils/playQueue';
import { SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { ownerPage } from './helpers/ownerPage';
import { fakeLog } from './helpers/padLog';
import { stubMatchMedia } from './helpers/stubMatchMedia';

expect.extend(matchers);

// The owner's Hogwarts Battle campaign: its record and castle, and the sheet that logs an attempt.

const attempt = (
  i: number,
  chapter: string,
  won: boolean,
  day: string,
  names: string[],
  houseRules: string[] = [],
) => ({
  id: `00000000-0000-4000-8000-0000000000${10 + i}`,
  gameId: 'hogwarts-battle',
  part: '',
  playedOn: `2026-12-${day}`,
  createdAt: i,
  chapter,
  houseRules,
  players: names.map((name) => ({ name, score: null, won })),
});
const PLAYS: ShownPlay[] = [
  attempt(1, 'game-1', true, '18', ['Ana', 'Ben'], ['Stack duplicates']),
  attempt(2, 'game-2', false, '19', ['Ana', 'Ben']),
  attempt(3, 'game-2', true, '19', ['Ana', 'Ben'], ['Stack duplicates', 'Split by cost']),
  attempt(4, 'game-3-monster-1', false, '20', ['Ana', 'Dee'], ['Detention amnesty']),
  attempt(5, 'game-3', false, '21', ['Ana', 'Ben', 'Cy'], ['Stack duplicates', 'Detention amnesty']),
].reverse();
/** All seven won, on the first try. */
const ALL_WON = Array.from({ length: 7 }, (_, i) => attempt(i, `game-${i + 1}`, true, '18', ['Ana', 'Ben'])).reverse();

const scrolled = vi.fn<(chapter: string | undefined, options: unknown) => void>();
let log: Omit<ReturnType<typeof fakeLog>, 'status' | 'pending'> & PlayLog;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  localStorage.clear();
  log = fakeLog();
  Element.prototype.scrollIntoView = function (options) {
    scrolled((this as HTMLElement).dataset.chapter, options);
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  scrolled.mockClear();
  localStorage.clear();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const page = (options: Omit<Parameters<typeof ownerPage>[1], 'log'> = {}) =>
  ownerPage(<HogwartsCampaignPage />, { log, ...options });

/** The campaign has never been started over. */
const never = { CampaignStart: () => ({ campaignStart: null }) };

async function show(plays: ShownPlay[] = PLAYS) {
  const spy = stubGraphql({ ...never, Plays: () => ({ plays }) });
  const view = render(page());
  await screen.findByRole('region', { name: 'Campaign map' });
  return { ...view, spy };
}

const map = () => screen.getByRole('region', { name: 'Campaign map' });
const stop = (name: RegExp) => within(map()).getByRole('button', { name });
/** The tries open under a game, latest first. */
const tries = () =>
  within(map())
    .queryAllByText(/^(Won|Lost), try/)
    .map((head) => head.closest('li')!.textContent);

/** Opens the sheet by the button, which names the row that's open. */
const openSheet = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Log (an attempt|Game)/ }));
  return within(screen.getByRole('dialog', { name: /^Log / }));
};
type Sheet = ReturnType<typeof openSheet>;
const saveButton = (sheet: Sheet) => sheet.getByRole('button', { name: /^(Save|Pick|Name|At most)/ });
const checked = (sheet: Sheet, role: 'radio' | 'checkbox') =>
  sheet
    .getAllByRole<HTMLInputElement>(role)
    .filter((box) => box.checked)
    .map((box) => box.getAttribute('aria-label') ?? box.closest('label')!.textContent);
const whoPlayed = (sheet: Sheet) => within(sheet.getByRole('group', { name: 'Who played' }));
const addBox = (sheet: Sheet, n: number) =>
  fireEvent.click(sheet.getByRole('radio', { name: n ? `Monster Box ${n}` : 'No Monster Box' }));
/** The name boxes under Who played, one for each seat. */
const boxes = (sheet: Sheet) => [
  ...sheet.getByRole('group', { name: 'Who played' }).querySelectorAll<HTMLInputElement>('input'),
];
const players = (sheet: Sheet) => boxes(sheet).map((box) => box.value);
const rename = (sheet: Sheet, i: number, value: string) => fireEvent.change(boxes(sheet)[i], { target: { value } });
/** Names the two empty boxes. */
const addTwo = (sheet: Sheet) => boxes(sheet).forEach((_, i) => rename(sheet, i, `Friend ${i}`));
const logged = (): LoggedPlay => log.log.mock.calls[0][0];

/** Taps the castle `dx`, `dy` from the middle of Game `n`'s window, in the drawing's own units. */
const tapWindow = (n: number, dx = 0, dy = 0) => {
  const tap = map().querySelector<HTMLButtonElement>('[data-shortcut]')!;
  // Drawn at twice its size, 10 in and 20 down.
  tap.getBoundingClientRect = () => new DOMRect(10, 20, 740, 768);
  const { cx, top } = GAME_WINDOWS[n - 1];
  fireEvent.click(tap, { clientX: 10 + 2 * (cx + dx), clientY: 20 + 2 * (top + 14.5 + dy) });
};
const windows = () => [...map().querySelectorAll<SVGGElement>('[data-window]')];
const rows = () => [...map().querySelectorAll<HTMLElement>('li[data-chapter]')];

describe('the campaign page', () => {
  it('shows the record and how each game stands', async () => {
    const { container } = await show();
    expect(document.title).toBe('Our Hogwarts Battle Campaign · The Game Room');
    expect(screen.getByRole('heading', { level: 1, name: 'Our Hogwarts Battle Campaign' })).toBeInTheDocument();
    expect(container.querySelector('header img')).toHaveAttribute(
      'src',
      SHELF.find((g) => g.slug === 'hogwarts-battle')!.img,
    );
    expect(screen.getByRole('region', { name: 'Campaign record' })).toHaveTextContent('2 of 7 games won2 wins3 losses');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      within(map())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      '1Game 1 Won on the first try',
      '2Game 2 Won on try 2',
      '3Game 3 2 tries so far',
      '4Game 4 Not tried yet',
      '5Game 5 Not tried yet',
      '6Game 6 Not tried yet',
      '7Game 7 Not tried yet',
    ]);
  });

  it('lights the castle’s windows and dresses the rows by how each game stands', async () => {
    await show();
    expect(within(map()).getByRole('img', { name: /^A castle at night/ })).toBeInTheDocument();
    expect(windows().map((w) => w.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(windows().map((w) => w.dataset.won)).toEqual(['true', 'true', 'false', 'false', 'false', 'false', 'false']);
    expect(windows().map((w) => w.dataset.next)).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
      'false',
    ]);
    const [one, , three, four] = windows();
    // Won: a glow and a gold window. Next: blue, ringed. The rest: dark.
    expect(one.querySelector('.fill-castle-lit')).not.toBeNull();
    expect(one.querySelector('circle')).not.toBeNull();
    expect(three.querySelector('.fill-castle-next')).not.toBeNull();
    expect(three.querySelector('.stroke-castle-ring')).not.toBeNull();
    expect(four.querySelector('.fill-castle-shut')).not.toBeNull();
    expect(four.querySelector('circle')).toBeNull();
    const dots = rows().map((li) => li.querySelector('button > span')!);
    expect(dots[0]).toHaveClass('bg-seal');
    expect(dots[2]).toHaveClass('bg-blue-fill');
    expect(dots[3]).toHaveClass('border-field');
    // A mark a try: lost, then won.
    const marks = [...rows()[1].querySelectorAll('button path')].map((m) => m.classList.contains('fill-gold'));
    expect(marks).toEqual([false, true]);
    expect(rows()[3].querySelectorAll('button svg')).toHaveLength(0);
  });

  it('flies the owl and the broom rider, unless less motion is asked for', async () => {
    const media = stubMatchMedia(false);
    await show();
    expect(map().querySelectorAll('animateMotion')).toHaveLength(2);
    // Told again until it lands: the page may not be listening yet.
    await waitFor(() => {
      act(() => media.set((query) => query === '(prefers-reduced-motion: reduce)'));
      expect(map().querySelectorAll('animate, animateMotion')).toHaveLength(0);
    });
  });

  it('opens a game’s row at a tap on its window, and brings it into view each time', async () => {
    await show();
    tapWindow(2);
    expect(stop(/^Game 2/)).toHaveAttribute('aria-expanded', 'true');
    tapWindow(2, 18, 18);
    expect(stop(/^Game 2/)).toHaveAttribute('aria-expanded', 'true');
    // A tap on no window does nothing.
    tapWindow(2, 27);
    expect(scrolled.mock.calls).toEqual([
      ['game-2', { block: 'nearest' }],
      ['game-2', { block: 'nearest' }],
    ]);
  });

  it('has no Monster Box section, and a box can be added to any game', async () => {
    await show();
    expect(screen.queryByRole('heading', { name: 'Monster Box of Monsters' })).toBeNull();
    fireEvent.click(stop(/^Game 1/));
    const sheet = openSheet();
    const group = within(sheet.getByRole('group', { name: 'Add a Monster Box' }));
    expect(group.getAllByRole('radio')).toHaveLength(5);
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeDisabled();
    addBox(sheet, 4);
    // Kept from last time, and usable now that a box is on the table.
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeChecked();
    // Taking the box off again drops its rule from what's saved.
    addBox(sheet, 0);
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeDisabled();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(saveButton(sheet));
    expect(logged()).toMatchObject({ chapter: 'game-1', houseRules: ['Stack duplicates'] });
  });

  it('opens the next game’s tries, and any other’s at a tap, one at a time', async () => {
    await show();
    expect(stop(/^Game 3/)).toHaveAttribute('aria-expanded', 'true');
    expect(tries()).toEqual([
      'Lost, try 2TodayAna, Ben, CyStack duplicatesDetention amnesty',
      'Lost, try 1Dec 20Ana, DeeMonster Box 1Detention amnesty',
    ]);
    fireEvent.click(stop(/^Game 2/));
    expect(stop(/^Game 3/)).toHaveAttribute('aria-expanded', 'false');
    expect(tries()).toEqual([
      'Won, try 2Dec 19Ana, BenStack duplicatesSplit by cost',
      'Lost, try 1Dec 19Ana, BenNo house rules',
    ]);
    fireEvent.click(stop(/^Game 2/));
    expect(tries()).toEqual([]);
    expect(stop(/^Game 2/)).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(stop(/^Game 5/));
    expect(within(map()).getByText('No tries yet.')).toBeInTheDocument();
  });

  it('names on its button the game it logs, and the sheet asks for none', async () => {
    await show();
    const button = () => screen.getByRole('button', { name: /^Log / });
    expect(button()).toHaveTextContent('Log Game 3');
    tapWindow(6);
    expect(button()).toHaveTextContent('Log Game 6');
    // With no row open, the next to play.
    fireEvent.click(stop(/^Game 6/));
    expect(button()).toHaveTextContent('Log Game 3');
    fireEvent.click(stop(/^Game 2/));
    expect(button()).toHaveTextContent('Log Game 2');
    const sheet = openSheet();
    expect(screen.getByRole('dialog', { name: 'Log Game 2' })).toBeInTheDocument();
    expect(sheet.queryByRole('group', { name: 'Which game' })).toBeNull();
  });

  it('starts at Game 1 with no window lit', async () => {
    await show([]);
    expect(windows().map((w) => w.dataset.won)).not.toContain('true');
    expect(screen.getByRole('region', { name: 'Campaign record' })).toHaveTextContent('0 of 7 games won0 wins0 losses');
    expect(within(map()).getByText('No tries yet.')).toBeInTheDocument();
    expect(stop(/^Game 1/)).toHaveTextContent('Up next');
  });

  it('says so once every game is won', async () => {
    const { unmount } = await show(ALL_WON);
    expect(screen.getByText('All 7 games won')).toBeInTheDocument();
    expect(windows().map((w) => w.dataset.won)).not.toContain('false');
    // No next game, so none is open.
    expect(tries()).toEqual([]);
    unmount();
    await show([attempt(1, 'game-1', true, '18', ['Ana', 'Ben']), attempt(2, 'game-2', false, '18', ['Ana', 'Ben'])]);
    expect(screen.getByRole('region', { name: 'Campaign record' })).toHaveTextContent(/1 win1 loss$/);
  });

  it('opens a won window on its room, and has people walk the great hall once Game 4 is won', async () => {
    const media = stubMatchMedia(false);
    const { unmount } = await show();
    const rooms = () => map().querySelectorAll('clipPath[id^="castle-room-"]');
    expect(rooms()).toHaveLength(2);
    expect(map().querySelector('.animate-castle-walk')).toBeNull();
    // Six pennants, the owl's two wings and the rider's cape change shape, and all stand still for less motion.
    const shapes = () => map().querySelectorAll('animate[attributeName="d"]');
    expect(shapes()).toHaveLength(9);
    await waitFor(() => {
      act(() => media.set((query) => query === '(prefers-reduced-motion: reduce)'));
      expect(shapes()).toHaveLength(0);
    });
    unmount();
    await show(ALL_WON);
    expect(rooms()).toHaveLength(7);
    expect(map().querySelectorAll('.animate-castle-walk')).toHaveLength(4);
  });

  it('draws a game’s marks as one picture, five to a line, the last line set to the right', async () => {
    await show(Array.from({ length: 7 }, (_, i) => attempt(i, 'game-1', i === 6, '18', ['Ana', 'Ben'])).reverse());
    const marks = rows()[0].querySelector('button svg')!;
    expect([marks.getAttribute('width'), marks.getAttribute('height')]).toEqual(['93', '42']);
    expect(marks).toHaveAttribute('viewBox', '0 0 93 42');
    const paths = [...marks.querySelectorAll('path')];
    expect(paths.map((path) => path.getAttribute('transform'))).toEqual([
      'translate(0 0)',
      'translate(19 0)',
      'translate(38 0)',
      'translate(57 0)',
      'translate(76 0)',
      'translate(57 22)',
      'translate(76 22)',
    ]);
    expect(paths.map((path) => path.classList.contains('fill-gold'))).toEqual(
      Array.from({ length: 7 }, (_, i) => i === 6),
    );
    // A game not tried has no picture.
    expect(rows()[1].querySelector('button svg')).toBeNull();
  });

  // A pass each: axe takes a while over the castle, and over the sheet's fields.
  const rules = { 'color-contrast': { enabled: false }, region: { enabled: false } };

  it('has no axe violations', async () => {
    const { container } = await show();
    vi.useRealTimers();
    expect(await axe(container, { rules })).toHaveNoViolations();
  }, 30_000);

  it('has no axe violations in its sheet', async () => {
    await show();
    vi.useRealTimers();
    openSheet();
    expect(await axe(screen.getByRole('dialog'), { rules })).toHaveNoViolations();
  }, 30_000);
});

describe('what the page and its sheet mark', () => {
  const dots = () => rows().map((row) => row.querySelector('.animate-seal-stamp') !== null);

  it('stamps the dot of the game just won, and no other', async () => {
    await show();
    expect(dots()).toEqual(Array(7).fill(false));
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save Game 3, won' }));
    expect(dots()).toEqual([false, false, true, false, false, false, false]);
  });

  it('nudges up the 5, and no other number', async () => {
    await show();
    expect(rows().map((row) => row.querySelector('.pb-px')?.textContent)).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => (n === 5 ? '5' : undefined)),
    );
  });

  it('numbers the Monster Boxes on their buttons, None first', async () => {
    await show();
    const sheet = openSheet();
    const faces = sheet.getAllByRole('radio', { name: /Monster Box/ }).map((radio) => radio.nextElementSibling);
    expect(faces.map((face) => face!.textContent)).toEqual(['None', '1', '2', '3', '4']);
  });

  it('keeps the picked game checked while the plays don’t load', async () => {
    stubGraphql({ ...never, Plays: () => gqlError('The log is resting') });
    render(page());
    await screen.findByRole('alert');
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Game 5' }));
    expect(checked(sheet, 'radio')).toContain('Game 5');
  });

  it('drops the last note when it cannot start over', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => gqlError('The box is stuck') });
    render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save Game 3, won' }));
    expect(screen.getByText(/^Game 3 won/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New campaign' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start over' })));
    expect(screen.queryByText(/^Game 3 won/)).toBeNull();
  });

  it('closes the open row on starting over, and says so without a winner’s colour', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => ({ startCampaign: 100 }) });
    render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    fireEvent.click(stop(/^Game 2/));
    fireEvent.click(screen.getByRole('button', { name: 'New campaign' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start over' })));
    expect(stop(/^Game 2/)).toHaveAttribute('aria-expanded', 'false');
    expect(stop(/^Game 1/)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('A new campaign has started.')).toHaveClass('bg-bg2');
  });
});

describe('starting a new campaign', () => {
  const confirm = () => within(screen.getByRole('dialog', { name: 'Start a new campaign?' }));
  const ask = () => fireEvent.click(screen.getByRole('button', { name: 'New campaign' }));
  const record = () => screen.getByRole('region', { name: 'Campaign record' });

  it('counts only the attempts saved since, keeping the group for the next', async () => {
    stubGraphql({ CampaignStart: () => ({ campaignStart: 2 }), Plays: () => ({ plays: PLAYS }) });
    render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    // Game 1's win and Game 2's loss came before it.
    expect(record()).toHaveTextContent('1 of 7 games won1 win2 losses');
    expect(windows()[0].dataset.won).toBe('false');
  });

  it('asks first, and Cancel leaves everything as it was', async () => {
    const { spy } = await show();
    ask();
    expect(confirm().getByText('The castle goes dark. Your old tries stay in the play log.')).toBeInTheDocument();
    fireEvent.click(confirm().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(operations(spy).map((o) => o.operationName)).not.toContain('StartCampaign');
    expect(record()).toHaveTextContent('2 of 7 games won');
  });

  it('darkens the castle, says so, and starts the next attempt with the same players', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => ({ startCampaign: 100 }) });
    render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    ask();
    await act(async () => fireEvent.click(confirm().getByRole('button', { name: 'Start over' })));
    expect(record()).toHaveTextContent('0 of 7 games won0 wins0 losses');
    expect(screen.getByRole('status')).toHaveTextContent('A new campaign has started.');
    expect(screen.queryByRole('button', { name: 'New campaign' })).toBeNull();
    // The button that asked has gone, so focus moves to one that stays.
    expect(screen.getByRole('button', { name: /^Log / })).toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
    const sheet = openSheet();
    expect(players(sheet)).toEqual(['Ana', 'Ben', 'Cy']);
    expect(checked(sheet, 'checkbox')).toEqual([expect.stringMatching(/^Stack duplicates/)]);
  });

  it('is quiet when the page is left before the new campaign starts', async () => {
    let answer: (value: unknown) => void = () => {};
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => new Promise((r) => (answer = r)) });
    const { unmount } = render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    ask();
    await act(async () => fireEvent.click(confirm().getByRole('button', { name: 'Start over' })));
    unmount();
    // A throw from the answer's handler would fail the run, as an unhandled rejection.
    await act(async () => answer({ startCampaign: 100 }));
  });

  it('says when it could not start over, and tries again', async () => {
    let fail = true;
    stubGraphql({
      ...never,
      Plays: () => ({ plays: PLAYS }),
      StartCampaign: () => (fail ? gqlError('The box is stuck') : { startCampaign: 100 }),
    });
    render(page());
    await screen.findByRole('region', { name: 'Campaign map' });
    ask();
    await act(async () => fireEvent.click(confirm().getByRole('button', { name: 'Start over' })));
    expect(screen.getByRole('alert')).toHaveTextContent('The box is stuck');
    expect(record()).toHaveTextContent('2 of 7 games won');
    fail = false;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(record()).toHaveTextContent('0 of 7 games won');
  });

  it('shows no castle while it can’t tell when the campaign started, and tries again', async () => {
    let fail = true;
    stubGraphql({
      CampaignStart: () => (fail ? gqlError('The clock stopped') : { campaignStart: null }),
      Plays: () => ({ plays: PLAYS }),
    });
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('The clock stopped');
    expect(screen.queryByRole('region')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Campaign map' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('who sees the campaign, and what it waits for', () => {
  it('is not found for anyone but the owner, who asks for nothing', () => {
    const spy = stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }) });
    render(page({ admin: false }));
    expect(screen.getByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
    expect(operations(spy)).toEqual([]);
  });

  it('is not found once the game has left the collection', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: [] }) });
    render(page({ games: { collection: [], comingSoon: [] } }));
    expect(await screen.findByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
  });

  const waiting = () => {
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('button')).toBeNull();
  };
  it('shows its header in grey while the session, the games or the plays are asked', async () => {
    let answer: (v: unknown) => void = () => {};
    stubGraphql({ ...never, Plays: () => new Promise((r) => (answer = r)) });
    const { rerender } = render(page({ admin: false, loaded: false }));
    waiting();
    rerender(page());
    waiting();
    await act(async () => answer({ plays: PLAYS }));
    expect(map()).toBeInTheDocument();
    rerender(page({ games: { collection: [], comingSoon: [], collectionStatus: 'loading' } }));
    waiting();
  });

  it('says when the plays don’t load, still logs an attempt at any game, and tries again', async () => {
    let fail = true;
    stubGraphql({ ...never, Plays: () => (fail ? gqlError('The log is resting') : { plays: PLAYS }) });
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('The log is resting');
    expect(screen.queryByRole('region')).toBeNull();
    const sheet = openSheet();
    expect(sheet.getAllByRole('radio').every((r) => !(r as HTMLInputElement).disabled)).toBe(true);
    // With no map to show it on, a save is still said.
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(sheet.getByRole('radio', { name: 'Game 5' }));
    addTwo(sheet);
    fireEvent.click(saveButton(sheet));
    expect(screen.getByText('Game 5 won.')).toBeInTheDocument();
    expect(scrolled).not.toHaveBeenCalled();
    fireEvent.click(openSheet().getByRole('button', { name: 'Close Log an attempt' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Campaign map' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('works without the collection, bar the house rules, and offers to load it again', async () => {
    const reload = vi.fn();
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }) });
    render(page({ games: { collection: [], comingSoon: [], collectionStatus: 'failed', reload } }));
    expect(await screen.findByRole('alert')).toHaveTextContent("The collection didn't load");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(screen.getByRole('region', { name: 'Campaign map' })).toBeInTheDocument();
    const sheet = openSheet();
    expect(sheet.queryByText('House rules')).toBeNull();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    expect(saveButton(sheet)).toBeEnabled();
    // Two to four still, as the box says.
    for (const i of [1, 2]) rename(sheet, i, '');
    expect(saveButton(sheet)).toHaveTextContent('Name at least 2 players');
  });
});

describe('logging an attempt', () => {
  it('starts at the next game with the last attempt’s players and rules, a Monster Box rule held back', async () => {
    localStorage.setItem('gameroom:player-names', JSON.stringify(['Eve', 'ben']));
    await show();
    const sheet = openSheet();
    expect(screen.getByRole('dialog', { name: 'Log Game 3' })).toBeInTheDocument();
    expect(checked(sheet, 'radio')).toEqual(['No Monster Box']);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(checked(sheet, 'checkbox')).toEqual([expect.stringMatching(/^Stack duplicates/)]);
    expect(players(sheet)).toEqual(['Ana', 'Ben', 'Cy']);
    // An emptied box offers the names this phone remembers, bar those already seated.
    rename(sheet, 0, '');
    const offer = within(sheet.getByRole('group', { name: 'Recent players' }));
    expect(offer.queryByRole('button', { name: 'ben' })).toBeNull();
    fireEvent.click(offer.getByRole('button', { name: 'Eve' }));
    expect(players(sheet)).toEqual(['Eve', 'Ben', 'Cy']);
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeDisabled();
    expect(sheet.getByRole('checkbox', { name: 'Epic mode' })).toBeEnabled();
    expect(sheet.getByRole('checkbox', { name: 'Stack duplicates' })).toHaveAccessibleDescription(/^When a card/);
    expect(sheet.getByText('Kept from last time')).toBeInTheDocument();
    expect(saveButton(sheet)).toBeDisabled();
    expect(saveButton(sheet)).toHaveTextContent('Pick Won or Lost');
  });

  it('saves a win: every player won, and the seal and window are stamped', async () => {
    await show();
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(sheet.getByRole('checkbox', { name: 'Epic mode' }));
    fireEvent.click(sheet.getByRole('checkbox', { name: 'Split by cost' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save Game 3, won' }));
    expect(logged()).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      gameId: 'hogwarts-battle',
      part: '',
      playedOn: '2026-12-21',
      chapter: 'game-3',
      // The game's own order, without the Monster Box's.
      houseRules: ['Split by cost', 'Stack duplicates', 'Epic mode'],
      players: ['Ana', 'Ben', 'Cy'].map((name) => ({ name, score: null, won: true })),
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Game 3 won.');
    expect(screen.getByText('Game 3 won.')).toHaveClass('bg-win/12');
    expect(stop(/^Game 3/)).toHaveAttribute('aria-expanded', 'true');
    expect(stop(/^Game 3/).querySelector('.animate-seal-stamp')).not.toBeNull();
    expect(map().querySelectorAll('.animate-seal-stamp')).toHaveLength(2);
    expect(scrolled.mock.calls).toEqual([['game-3', { block: 'center' }]]);
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Ana', 'Ben', 'Cy']);
    // The next sheet clears what was said.
    openSheet();
    expect(screen.queryByText('Game 3 won.')).toBeNull();
  });

  it('shows an attempt not sent yet, and says when it waits on the phone', async () => {
    const { rerender } = await show();
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(saveButton(sheet));
    log = { ...log, pending: [{ kind: 'log', play: logged() }], waiting: 1, status: () => 'queued' };
    await act(async () => rerender(page()));
    expect(screen.getByText('3 of 7 games won')).toBeInTheDocument();
    expect(stop(/^Game 4/)).toHaveTextContent('Up next');
    expect(tries()[0]).toMatch(/^Won, try 3Today/);
    expect(screen.getByText("A play waits on this phone, to send once it's online")).toBeInTheDocument();
  });

  it('says when the log never took the attempt', async () => {
    // Every play reads as refused, but only one this visit saved is said so.
    log.status = () => 'refused';
    await show();
    expect(screen.queryByText(/wasn't saved/)).toBeNull();
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Lost' }));
    fireEvent.click(saveButton(sheet));
    expect(screen.getByRole('alert')).toHaveTextContent("A play wasn't saved: the log can't take it");
  });

  it('saves a loss with a Monster Box added, and its own rule, on an earlier day', async () => {
    await show();
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Lost' }));
    addBox(sheet, 2);
    expect(checked(sheet, 'radio')).toEqual(['Lost', 'Monster Box 2']);
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeChecked();
    fireEvent.click(sheet.getByRole('checkbox', { name: 'Stack duplicates' }));
    expect(sheet.getByText('Today')).toBeInTheDocument();
    const date = sheet.getByLabelText(/^Date/);
    expect(date).toHaveAttribute('max', '2026-12-21');
    // jsdom has no picker to open, as an older browser hasn't.
    fireEvent.click(date);
    fireEvent.change(date, { target: { value: '2026-12-14' } });
    expect(sheet.getByText('Dec 14')).toBeInTheDocument();
    fireEvent.click(sheet.getByRole('button', { name: 'Save Game 3, lost' }));
    expect(logged()).toMatchObject({
      chapter: 'game-3-monster-2',
      playedOn: '2026-12-14',
      houseRules: ['Detention amnesty'],
      players: [{ won: false }, { won: false }, { won: false }],
    });
    expect(screen.getByText('Game 3 lost. The path will wait for you.')).toHaveClass('bg-bg2');
    expect(map().querySelector('.animate-seal-stamp')).toBeNull();
    expect(stop(/^Game 3/)).toHaveAttribute('aria-expanded', 'true');
    expect(scrolled.mock.calls).toEqual([['game-3', { block: 'center' }]]);
  });

  it('keeps the Monster Box added last time', async () => {
    const { unmount } = await show([attempt(1, 'game-1', false, '18', ['Ana', 'Ben'], ['Detention amnesty'])]);
    let sheet = openSheet();
    expect(checked(sheet, 'radio')).toEqual(['No Monster Box']);
    unmount();
    await show([attempt(2, 'game-1-monster-3', false, '18', ['Ana', 'Ben'], ['Detention amnesty'])]);
    sheet = openSheet();
    expect(checked(sheet, 'radio')).toEqual(['Monster Box 3']);
    expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeChecked();
  });

  it('stamps no seal for a win of a game already won', async () => {
    await show();
    fireEvent.click(stop(/^Game 1/));
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(saveButton(sheet));
    expect(screen.getByRole('status')).toHaveTextContent('Game 1 won.');
    expect(map().querySelector('.animate-seal-stamp')).toBeNull();
  });

  it('needs two to four players, each with a name', async () => {
    await show();
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Remove Player 2' }));
    expect(players(sheet)).toEqual(['Ana', 'Cy']);
    // Nobody comes off a table of two.
    expect(whoPlayed(sheet).queryByRole('button', { name: /^Remove/ })).toBeNull();
    rename(sheet, 1, '');
    expect(saveButton(sheet)).toBeDisabled();
    expect(saveButton(sheet)).toHaveTextContent('Name at least 2 players');
    rename(sheet, 1, 'Dee');
    for (const n of [3, 4]) {
      fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Add player' }));
      rename(sheet, n - 1, `Friend ${n}`);
    }
    expect(boxes(sheet)).toHaveLength(4);
    expect(whoPlayed(sheet).queryByRole('button', { name: 'Add player' })).toBeNull();
    expect(saveButton(sheet)).toBeEnabled();
  });

  it('holds back a table of five the log already has', async () => {
    await show([attempt(1, 'game-1', false, '18', ['Ana', 'Ben', 'Cy', 'Dee', 'Eve'])]);
    const sheet = openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    expect(saveButton(sheet)).toHaveTextContent('At most 4 players can play');
  });

  it('starts with empty boxes, leaves repeats out, and remembers who played', async () => {
    await show([]);
    const sheet = openSheet();
    expect(sheet.queryByText('Kept from last time')).toBeNull();
    expect(players(sheet)).toEqual(['', '']);
    fireEvent.click(sheet.getByRole('radio', { name: 'Won' }));
    fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Add player' }));
    rename(sheet, 0, ' Fay ');
    rename(sheet, 1, 'fay');
    expect(saveButton(sheet)).toHaveTextContent('Name at least 2 players');
    rename(sheet, 2, 'Gus');
    fireEvent.click(saveButton(sheet));
    expect(logged().players.map((p) => p.name)).toEqual(['Fay', 'Gus']);
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Fay', 'Gus']);
  });
});

describe('the way in from the rules page', () => {
  function Arrived() {
    const { state }: Location<unknown> = useLocation();
    return <h1>{JSON.stringify(state)}</h1>;
  }
  const link = () =>
    render(
      <MemoryRouter initialEntries={['/rules/hogwarts-battle/game-4']}>
        <Routes>
          <Route path="/rules/*" element={<CampaignLink from="/rules/hogwarts-battle/game-4" />} />
          <Route path="/campaign/hogwarts-battle" element={<Arrived />} />
        </Routes>
      </MemoryRouter>,
    );

  it('is a link for the owner, which remembers the page to go back to', async () => {
    localStorage.setItem('gameroom:owner', '1');
    stubGraphql({ Session: () => ({ session: { admin: true } }) });
    link();
    fireEvent.click(await screen.findByRole('link', { name: 'Our Hogwarts Battle Campaign' }));
    expect(screen.getByRole('heading')).toHaveTextContent('{"backTo":"/rules/hogwarts-battle/game-4"}');
  });

  it('is nothing for a visitor, who asks for no session', async () => {
    const spy = stubGraphql({ Session: () => ({ session: { admin: true } }) });
    link();
    await act(async () => {});
    expect(screen.queryByRole('link')).toBeNull();
    expect(operations(spy)).toEqual([]);
  });
});
