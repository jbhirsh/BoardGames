import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HogwartsCampaign from '../components/HogwartsCampaign';
import { GAME_WINDOWS } from '../data/castleDrawing';
import type { PlayLog } from '../context/playLogValue';
import type { ShownPlay } from '../utils/playLog';
import type { LoggedPlay } from '../utils/playQueue';
import { buttonIn, buttonsIn, press } from './helpers/buttons';
import { SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { ownerPage } from './helpers/ownerPage';
import { fakeLog } from './helpers/padLog';
import { shares } from './helpers/shares';
import { stubMatchMedia } from './helpers/stubMatchMedia';

expect.extend(matchers);

// jsdom has no layout for color-contrast, and a part of a page has no landmarks of its own. Axe compiles its rules
// on its first scan, done here so no one test waits for it.
const { violations, passes, incomplete, inapplicable } = await axe(document.createElement('main'), {
  rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
});
const RULES = shares(
  [violations, passes, incomplete, inapplicable].flat().map((rule) => rule.id),
  8,
);

// The owner's Hogwarts Battle campaign, as the Campaign tab draws it. It has the record, the castle and the sheet that
// logs an attempt.

const attempt = (
  i: number,
  chapter: string,
  won: boolean,
  { day, names, houseRules = [] }: { day: string; names: string[]; houseRules?: string[] },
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
  attempt(1, 'game-1', true, { day: '18', names: ['Ana', 'Ben'], houseRules: ['Stack duplicates'] }),
  attempt(2, 'game-2', false, { day: '19', names: ['Ana', 'Ben'] }),
  attempt(3, 'game-2', true, { day: '19', names: ['Ana', 'Ben'], houseRules: ['Stack duplicates', 'Split by cost'] }),
  attempt(4, 'game-3-monster-1', false, { day: '20', names: ['Ana', 'Dee'], houseRules: ['Detention amnesty'] }),
  attempt(5, 'game-3', false, {
    day: '21',
    names: ['Ana', 'Ben', 'Cy'],
    houseRules: ['Stack duplicates', 'Detention amnesty'],
  }),
].reverse();
/** One win, with a rule of the Monster Box's to keep. */
const ONE = [
  attempt(1, 'game-1', true, {
    day: '18',
    names: ['Ana', 'Ben'],
    houseRules: ['Stack duplicates', 'Detention amnesty'],
  }),
];
/** All seven won, on the first try. */
const ALL_WON = Array.from({ length: 7 }, (_, i) =>
  attempt(i, `game-${i + 1}`, true, { day: '18', names: ['Ana', 'Ben'] }),
).reverse();

const scrolled = vi.fn<(chapter: string | undefined, options: unknown) => void>();
let log: Omit<ReturnType<typeof fakeLog>, 'status' | 'pending'> & PlayLog;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  localStorage.clear();
  log = fakeLog();
  Element.prototype.scrollIntoView = function (options) {
    const { chapter, window: ringed } = (this as HTMLElement).dataset;
    scrolled(chapter ?? ringed, options);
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

const GAME = SHELF.find((g) => g.slug === 'hogwarts-battle')!;
/** The tab as the rules page holds it: the queued attempts outlive the campaign's own mounting. */
function Tab({ shown, game = GAME }: { shown: boolean; game?: typeof GAME }) {
  const [queued, setQueued] = useState<readonly string[]>([]);
  return shown ? (
    <HogwartsCampaign game={game} queued={queued} onQueued={(id) => setQueued((was) => [...was, id])} />
  ) : null;
}
const page = (shown = true) => ownerPage(<Tab shown={shown} />, { log });

/** The campaign has never been started over. */
const never = { CampaignStart: () => ({ campaignStart: null }) };

// The page's parts by their markup: a role query over the castle's drawing and every button is slow.
const region = (name: 'Campaign map' | 'Campaign record') => screen.getByLabelText(name, { selector: 'section' });
const findMap = () => screen.findByLabelText('Campaign map', { selector: 'section' });
/** The one element with `role`, failing on none or several. */
const only = (role: 'status' | 'alert') => {
  const found = document.querySelectorAll<HTMLElement>(`[role="${role}"]`);
  expect(found).toHaveLength(1);
  return found[0];
};
const findAlert = () => waitFor(() => only('alert'));
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

async function show(plays: ShownPlay[] = PLAYS) {
  const spy = stubGraphql({ ...never, Plays: () => ({ plays }) });
  const view = render(page());
  await findMap();
  return { ...view, spy };
}

const map = () => region('Campaign map');
/** A game's row's button. */
const stop = (n: number) => map().querySelector<HTMLButtonElement>(`li[data-chapter="game-${n}"] > button`)!;
/** The tries open under a game, latest first. */
const tries = () =>
  within(map())
    .queryAllByText(/^(Won|Lost), try/)
    .map((head) => head.closest('li')!.textContent);

/** Opens the sheet by the button, which names the row that's open. */
const openSheet = () => {
  press(document, /^Log (an attempt|Game)/);
  expect(dialog()).toHaveAccessibleName(/^Log /);
  return within(dialog()!);
};
type Sheet = ReturnType<typeof openSheet>;
const nameOf = (box: HTMLInputElement) => box.getAttribute('aria-label') ?? box.closest('label')!.textContent;
const inputs = (role: 'radio' | 'checkbox') => [
  ...dialog()!.querySelectorAll<HTMLInputElement>(`input[type="${role}"]`),
];
/** The sheet's one radio or checkbox whose name starts with `name`. */
const input = (role: 'radio' | 'checkbox', name: string) => {
  const found = inputs(role).filter((box) => nameOf(box).startsWith(name));
  expect(found).toHaveLength(1);
  return found[0];
};
const radio = (name: string) => input('radio', name);
/** A house rule's box, named by the rule alone, not its description. */
const checkbox = (name: string) => {
  const box = input('checkbox', name);
  expect(box).toHaveAccessibleName(name);
  return box;
};
const saveButton = () => buttonIn(dialog()!, /^(Save|Pick|Name|At most)/);
const checked = (role: 'radio' | 'checkbox') =>
  inputs(role)
    .filter((box) => box.checked)
    .map(nameOf);
const whoPlayed = (sheet: Sheet) => within(sheet.getByRole('group', { name: 'Who played' }));
/** Adds Monster Box `n`, or takes it off if it's the one added. */
const toggleBox = (n: number) => fireEvent.click(checkbox(`Monster Box ${n}`));
/** The Monster Box added, by its name, or none. */
const boxAdded = () => checked('checkbox').filter((name) => name.startsWith('Monster Box'));
/** A house rule's box, or nothing when it isn't offered. */
const offered = (name: string) => inputs('checkbox').find((box) => nameOf(box)?.startsWith(name));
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
const windows = () => [...map().querySelectorAll<SVGGElement>('g[data-window]')];
const rows = () => [...map().querySelectorAll<HTMLElement>('li[data-chapter]')];
/** Holds back animation frames, to run by hand: waiting on jsdom's own makes a test slow. */
function holdFrames(): () => void {
  const held = new Map<number, FrameRequestCallback>();
  let last = 0;
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    held.set(++last, frame);
    return last;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => held.delete(id));
  return () => {
    // A Map's walk reaches the frames asked for during it.
    for (const [id, frame] of held) {
      held.delete(id);
      frame(0);
    }
  };
}

describe('the campaign', () => {
  // First in the file: a first draw runs far slower, and this test asks little of it.
  it('holds its place while the plays are asked', async () => {
    let answer: (v: unknown) => void = () => {};
    stubGraphql({ ...never, Plays: () => new Promise((r) => (answer = r)) });
    render(page());
    expect(only('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('button')).toBeNull();
    await act(() => Promise.resolve(answer({ plays: PLAYS })));
    expect(map()).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('shows the record and how each game stands', async () => {
    await show();
    // A box played, and still no section of its own.
    expect(screen.queryByText('Monster Box of Monsters')).toBeNull();
    // A tab of the rules page: no title or header of its own.
    expect(document.querySelector('h1')).toBeNull();
    expect(region('Campaign record')).toHaveTextContent('2 of 7 games won2 wins3 losses');
    expect(dialog()).toBeNull();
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

  it('rings the window of the game open in the rows, and none once it’s closed', async () => {
    await show();
    const ringed = () =>
      windows()
        .filter((w) => w.querySelector('.stroke-castle-ring'))
        .map((w) => w.dataset.window);
    expect(ringed()).toEqual(['game-3']);
    fireEvent.click(stop(6));
    expect(ringed()).toEqual(['game-6']);
    // A won game's window too.
    fireEvent.click(stop(1));
    expect(ringed()).toEqual(['game-1']);
    fireEvent.click(stop(1));
    expect(ringed()).toEqual([]);
    tapWindow(5);
    expect(ringed()).toEqual(['game-5']);
  });

  it('brings a picked row’s window into view beside the rows, and nothing for a row closing', async () => {
    await show();
    const runFrames = holdFrames();
    // jsdom lays nothing out, so the wide layout's sticky frame is set by hand.
    const frame = map().querySelector('svg[role="img"]')!.parentElement!.parentElement!;
    // Above the rows, the page stays where the tap was.
    fireEvent.click(stop(5));
    runFrames();
    expect(scrolled).not.toHaveBeenCalled();
    frame.style.position = 'sticky';
    fireEvent.click(stop(6));
    runFrames();
    expect(scrolled.mock.calls).toEqual([['game-6', { block: 'nearest' }]]);
    scrolled.mockClear();
    fireEvent.click(stop(6));
    runFrames();
    expect(scrolled).not.toHaveBeenCalled();
    // Opened and closed again before a frame runs.
    fireEvent.click(stop(4));
    fireEvent.click(stop(4));
    runFrames();
    expect(scrolled).not.toHaveBeenCalled();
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
    const runFrames = holdFrames();
    tapWindow(2);
    expect(stop(2)).toHaveAttribute('aria-expanded', 'true');
    runFrames();
    expect(scrolled).toHaveBeenCalledTimes(1);
    tapWindow(2, 18, 18);
    expect(stop(2)).toHaveAttribute('aria-expanded', 'true');
    // A tap on no window does nothing.
    tapWindow(2, 27);
    runFrames();
    expect(scrolled.mock.calls).toEqual([
      ['game-2', { block: 'nearest' }],
      ['game-2', { block: 'nearest' }],
    ]);
  });

  it('lets a Monster Box be added to any game', async () => {
    await show(ONE);
    fireEvent.click(stop(1));
    const sheet = openSheet();
    const group = within(sheet.getByRole('group', { name: 'Add a Monster Box' }));
    expect(group.getAllByRole('checkbox')).toHaveLength(4);
    expect(boxAdded()).toEqual([]);
    expect(offered('Detention amnesty')).toBeUndefined();
    toggleBox(1);
    toggleBox(4);
    expect(boxAdded()).toEqual(['Monster Box 4']);
    // Kept from last time, and offered now that a box is on the table.
    expect(checkbox('Detention amnesty')).toBeChecked();
    toggleBox(4);
    expect(boxAdded()).toEqual([]);
    expect(offered('Detention amnesty')).toBeUndefined();
  });

  it('drops a Monster Box’s rule from what’s saved once the box is taken off', async () => {
    await show(ONE);
    fireEvent.click(stop(1));
    openSheet();
    toggleBox(4);
    toggleBox(4);
    expect(offered('Detention amnesty')).toBeUndefined();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    expect(logged()).toMatchObject({ chapter: 'game-1', houseRules: ['Stack duplicates'] });
  });

  it('has no House rules until a box is added, in a game whose only rule is a box’s', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: ONE }) });
    const boxOnly = GAME.houseRules!.filter((rule) => rule.text.startsWith('Monster Box:'));
    expect(boxOnly).toHaveLength(1);
    render(ownerPage(<Tab shown game={{ ...GAME, houseRules: boxOnly }} />, { log }));
    await findMap();
    const sheet = openSheet();
    expect(sheet.queryByText('House rules')).toBeNull();
    toggleBox(1);
    expect(sheet.getByText('House rules')).toBeInTheDocument();
  });

  it('opens the next game’s tries, and any other’s at a tap, one at a time', async () => {
    await show();
    expect(stop(3)).toHaveAttribute('aria-expanded', 'true');
    expect(tries()).toEqual([
      'Lost, try 2TodayAna, Ben, CyStack duplicatesDetention amnesty',
      'Lost, try 1Dec 20Ana, DeeMonster Box 1Detention amnesty',
    ]);
    fireEvent.click(stop(2));
    expect(stop(3)).toHaveAttribute('aria-expanded', 'false');
    expect(tries()).toEqual([
      'Won, try 2Dec 19Ana, BenStack duplicatesSplit by cost',
      'Lost, try 1Dec 19Ana, BenNo house rules',
    ]);
    fireEvent.click(stop(2));
    expect(tries()).toEqual([]);
    expect(stop(2)).toHaveAttribute('aria-expanded', 'false');
  });

  it('says a game not tried has no tries', async () => {
    await show();
    fireEvent.click(stop(5));
    expect(within(map()).getByText('No tries yet.')).toBeInTheDocument();
  });

  it('names on its button the game it logs, and the sheet asks for none', async () => {
    await show();
    const button = () => buttonIn(document, /^Log /);
    expect(button()).toHaveTextContent('Log Game 3');
    tapWindow(6);
    expect(button()).toHaveTextContent('Log Game 6');
    // With no row open, the next to play.
    fireEvent.click(stop(6));
    expect(button()).toHaveTextContent('Log Game 3');
    fireEvent.click(stop(2));
    expect(button()).toHaveTextContent('Log Game 2');
    const sheet = openSheet();
    expect(dialog()).toHaveAccessibleName('Log Game 2');
    expect(sheet.queryByRole('group', { name: 'Which game' })).toBeNull();
  });

  it('starts at Game 1 with no window lit', async () => {
    await show([]);
    expect(windows().map((w) => w.dataset.won)).not.toContain('true');
    expect(region('Campaign record')).toHaveTextContent('0 of 7 games won0 wins0 losses');
    expect(within(map()).getByText('No tries yet.')).toBeInTheDocument();
    expect(stop(1)).toHaveTextContent('Up next');
  });

  it('says so once every game is won', async () => {
    const { unmount } = await show(ALL_WON);
    expect(screen.getByText('All 7 games won')).toBeInTheDocument();
    expect(windows().map((w) => w.dataset.won)).not.toContain('false');
    // No next game, so none is open.
    expect(tries()).toEqual([]);
    unmount();
    await show([
      attempt(1, 'game-1', true, { day: '18', names: ['Ana', 'Ben'] }),
      attempt(2, 'game-2', false, { day: '18', names: ['Ana', 'Ben'] }),
    ]);
    expect(region('Campaign record')).toHaveTextContent(/1 win1 loss$/);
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
    await show(
      Array.from({ length: 7 }, (_, i) =>
        attempt(i, 'game-1', i === 6, { day: '18', names: ['Ana', 'Ben'] }),
      ).reverse(),
    );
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

  // A share of the rules each: axe takes a while over the castle, and over the sheet's fields.
  // The sheet's scans come first, as a file's first scan of a whole page runs far slower.
  const ruleShare = (values: string[]) => ({ runOnly: { type: 'rule' as const, values } });

  it.each(RULES)(
    'has no axe violations in its sheet (rules, part %i)',
    async (_part, rules) => {
      await show();
      vi.useRealTimers();
      openSheet();
      expect(await axe(dialog()!, ruleShare(rules))).toHaveNoViolations();
    },
    30_000,
  );

  it.each(RULES)(
    'has no axe violations (rules, part %i)',
    async (_part, rules) => {
      const { container } = await show();
      vi.useRealTimers();
      expect(await axe(container, ruleShare(rules))).toHaveNoViolations();
    },
    30_000,
  );
});

describe('what the page and its sheet mark', () => {
  const dots = () => rows().map((row) => row.querySelector('.animate-seal-stamp') !== null);

  it('stamps the dot of the game just won, and no other', async () => {
    await show();
    expect(dots()).toEqual(Array(7).fill(false));
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(buttonIn(dialog()!, 'Save Game 3, won'));
    expect(dots()).toEqual([false, false, true, false, false, false, false]);
  });

  it('nudges up the 5, and no other number', async () => {
    await show();
    expect(rows().map((row) => row.querySelector('.pb-px')?.textContent)).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => (n === 5 ? '5' : undefined)),
    );
  });

  it('numbers the Monster Boxes on their buttons', async () => {
    await show();
    const sheet = openSheet();
    const faces = sheet.getAllByRole('checkbox', { name: /Monster Box/ }).map((box) => box.nextElementSibling);
    expect(faces.map((face) => face!.textContent)).toEqual(['1', '2', '3', '4']);
  });

  it('keeps the picked game checked while the plays don’t load', async () => {
    stubGraphql({ ...never, Plays: () => gqlError('The log is resting') });
    render(page());
    await findAlert();
    openSheet();
    fireEvent.click(radio('Game 5'));
    expect(checked('radio')).toContain('Game 5');
  });

  it('drops the last note when it cannot start over', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => gqlError('The box is stuck') });
    render(page());
    await findMap();
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(buttonIn(dialog()!, 'Save Game 3, won'));
    expect(screen.getByText(/^Game 3 won/)).toBeInTheDocument();
    fireEvent.click(buttonIn(document, 'New campaign'));
    await act(() => Promise.resolve(fireEvent.click(buttonIn(document, 'Start over'))));
    expect(screen.queryByText(/^Game 3 won/)).toBeNull();
  });

  it('closes the open row on starting over, and says so without a winner’s colour', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => ({ startCampaign: 100 }) });
    render(page());
    await findMap();
    fireEvent.click(stop(2));
    fireEvent.click(buttonIn(document, 'New campaign'));
    await act(() => Promise.resolve(fireEvent.click(buttonIn(document, 'Start over'))));
    expect(stop(2)).toHaveAttribute('aria-expanded', 'false');
    expect(stop(1)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('A new campaign has started.')).toHaveClass('bg-bg2');
  });
});

describe('starting a new campaign', () => {
  const confirm = () => within(screen.getByRole('dialog', { name: 'Start a new campaign?' }));
  const ask = () => fireEvent.click(buttonIn(document, 'New campaign'));
  const record = () => region('Campaign record');

  it('counts only the attempts saved since, keeping the group for the next', async () => {
    stubGraphql({ CampaignStart: () => ({ campaignStart: 2 }), Plays: () => ({ plays: PLAYS }) });
    render(page());
    await findMap();
    // Game 1's win and Game 2's loss came before it.
    expect(record()).toHaveTextContent('1 of 7 games won1 win2 losses');
    expect(windows()[0].dataset.won).toBe('false');
  });

  it('asks first, and Cancel leaves everything as it was', async () => {
    const { spy } = await show();
    ask();
    expect(confirm().getByText('The castle goes dark. Your old tries stay in the play log.')).toBeInTheDocument();
    fireEvent.click(confirm().getByRole('button', { name: 'Cancel' }));
    expect(dialog()).toBeNull();
    expect(operations(spy).map((o) => o.operationName)).not.toContain('StartCampaign');
    expect(record()).toHaveTextContent('2 of 7 games won');
  });

  it('darkens the castle, says so, and starts the next attempt with the same players', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => ({ startCampaign: 100 }) });
    render(page());
    await findMap();
    ask();
    await act(() => Promise.resolve(fireEvent.click(confirm().getByRole('button', { name: 'Start over' }))));
    expect(record()).toHaveTextContent('0 of 7 games won0 wins0 losses');
    expect(only('status')).toHaveTextContent('A new campaign has started.');
    expect(buttonsIn(document, 'New campaign')).toHaveLength(0);
    // The button that asked has gone, so focus moves to one that stays.
    expect(buttonIn(document, /^Log /)).toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
    const sheet = openSheet();
    expect(players(sheet)).toEqual(['Ana', 'Ben', 'Cy']);
    expect(checked('checkbox')).toEqual([expect.stringMatching(/^Stack duplicates/)]);
  });

  it('is quiet when the page is left before the new campaign starts', async () => {
    let answer: (value: unknown) => void = () => {};
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => new Promise((r) => (answer = r)) });
    const { unmount } = render(page());
    await findMap();
    ask();
    await act(() => Promise.resolve(fireEvent.click(confirm().getByRole('button', { name: 'Start over' }))));
    unmount();
    // A throw from the answer's handler would fail the run, as an unhandled rejection.
    await act(() => Promise.resolve(answer({ startCampaign: 100 })));
    expect(document.body).toHaveTextContent(/^$/);
  });

  it('says when it could not start over, and tries again', async () => {
    let fail = true;
    stubGraphql({
      ...never,
      Plays: () => ({ plays: PLAYS }),
      StartCampaign: () => (fail ? gqlError('The box is stuck') : { startCampaign: 100 }),
    });
    render(page());
    await findMap();
    ask();
    await act(() => Promise.resolve(fireEvent.click(confirm().getByRole('button', { name: 'Start over' }))));
    expect(only('alert')).toHaveTextContent('The box is stuck');
    expect(record()).toHaveTextContent('2 of 7 games won');
    fail = false;
    await act(() => Promise.resolve(fireEvent.click(buttonIn(document, 'Try again'))));
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(record()).toHaveTextContent('0 of 7 games won');
  });

  it('shows no castle while it can’t tell when the campaign started, and tries again', async () => {
    let fail = true;
    stubGraphql({
      CampaignStart: () => (fail ? gqlError('The clock stopped') : { campaignStart: null }),
      Plays: () => ({ plays: PLAYS }),
    });
    render(page());
    expect(await findAlert()).toHaveTextContent('The clock stopped');
    expect(document.querySelector('section[aria-label]')).toBeNull();
    fail = false;
    fireEvent.click(buttonIn(document, 'Try again'));
    expect(await findMap()).toBeInTheDocument();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('what the campaign waits for', () => {
  it('says when the plays don’t load, still logs an attempt at any game, and tries again', async () => {
    let fail = true;
    stubGraphql({ ...never, Plays: () => (fail ? gqlError('The log is resting') : { plays: PLAYS }) });
    render(page());
    expect(await findAlert()).toHaveTextContent('The log is resting');
    expect(document.querySelector('section[aria-label]')).toBeNull();
    const sheet = openSheet();
    expect(sheet.getAllByRole('radio').every((r) => !(r as HTMLInputElement).disabled)).toBe(true);
    // With no map to show it on, a save is still said.
    fireEvent.click(radio('Won'));
    fireEvent.click(radio('Game 5'));
    addTwo(sheet);
    fireEvent.click(saveButton());
    expect(screen.getByText('Game 5 won.')).toBeInTheDocument();
    expect(scrolled.mock.calls).toEqual([[undefined, { block: 'start' }]]);
    fireEvent.click((openSheet(), buttonIn(dialog()!, 'Close Log an attempt')));
    expect(dialog()).toBeNull();
    fail = false;
    fireEvent.click(buttonIn(document, 'Try again'));
    expect(await findMap()).toBeInTheDocument();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('logging an attempt', () => {
  it('starts at the next game with the last attempt’s players and rules, a Monster Box rule held back', async () => {
    localStorage.setItem('gameroom:player-names', JSON.stringify(['Eve', 'ben']));
    await show();
    const sheet = openSheet();
    expect(dialog()).toHaveAccessibleName('Log Game 3');
    expect(boxAdded()).toEqual([]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(checked('checkbox')).toEqual([expect.stringMatching(/^Stack duplicates/)]);
    expect(players(sheet)).toEqual(['Ana', 'Ben', 'Cy']);
    // An emptied box offers the names this phone remembers, bar those already seated.
    rename(sheet, 0, '');
    const offer = within(sheet.getByRole('group', { name: 'Recent players' }));
    expect(offer.queryByRole('button', { name: 'ben' })).toBeNull();
    fireEvent.click(offer.getByRole('button', { name: 'Eve' }));
    expect(players(sheet)).toEqual(['Eve', 'Ben', 'Cy']);
    expect(offered('Detention amnesty')).toBeUndefined();
    expect(checkbox('Epic mode')).toBeEnabled();
    expect(checkbox('Stack duplicates')).toHaveAccessibleDescription(/^When a card/);
    expect(sheet.getByText('Kept from last time')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveTextContent('Pick Won or Lost');
  });

  it('saves a win: every player won, and the seal and window are stamped', async () => {
    await show();
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(checkbox('Epic mode'));
    fireEvent.click(checkbox('Split by cost'));
    fireEvent.click(buttonIn(dialog()!, 'Save Game 3, won'));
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
    expect(dialog()).toBeNull();
    expect(only('status')).toHaveTextContent('Game 3 won.');
    expect(screen.getByText('Game 3 won.')).toHaveClass('bg-win/12');
    expect(stop(3)).toHaveAttribute('aria-expanded', 'true');
    expect(stop(3).querySelector('.animate-seal-stamp')).not.toBeNull();
    expect(map().querySelectorAll('.animate-seal-stamp')).toHaveLength(2);
    // The result comes into view, the castle under it.
    expect(scrolled.mock.calls).toEqual([[undefined, { block: 'start' }]]);
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Ana', 'Ben', 'Cy']);
    // The next sheet clears what was said.
    openSheet();
    expect(screen.queryByText('Game 3 won.')).toBeNull();
  });

  it('shows an attempt not sent yet, and says when it waits on the phone', async () => {
    const { rerender } = await show();
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    log = { ...log, pending: [{ kind: 'log', play: logged() }], waiting: 1, status: () => 'queued' };
    await act(() => Promise.resolve(rerender(page())));
    expect(screen.getByText('3 of 7 games won')).toBeInTheDocument();
    expect(stop(4)).toHaveTextContent('Up next');
    expect(tries()[0]).toMatch(/^Won, try 3Today/);
    expect(screen.getByText("A play waits on this phone, to send once it's online")).toBeInTheDocument();
  });

  it('says when the log never took the attempt', async () => {
    // Every play reads as refused, but only one this visit saved is said so.
    log.status = () => 'refused';
    const { rerender } = await show();
    expect(screen.queryByText(/wasn't saved/)).toBeNull();
    openSheet();
    fireEvent.click(radio('Lost'));
    fireEvent.click(saveButton());
    expect(only('alert')).toHaveTextContent("A play wasn't saved: the log can't take it");
    // Still said after another tab and back.
    await act(() => Promise.resolve(rerender(page(false))));
    await act(() => Promise.resolve(rerender(page())));
    expect(await findAlert()).toHaveTextContent("A play wasn't saved: the log can't take it");
  });

  it('saves a loss with a Monster Box added, and its own rule, on an earlier day', async () => {
    await show();
    const sheet = openSheet();
    fireEvent.click(radio('Lost'));
    toggleBox(2);
    expect(checked('radio')).toEqual(['Lost']);
    expect(boxAdded()).toEqual(['Monster Box 2']);
    expect(checkbox('Detention amnesty')).toBeChecked();
    fireEvent.click(checkbox('Stack duplicates'));
    expect(sheet.getByText('Today')).toBeInTheDocument();
    const date = sheet.getByLabelText(/^Date/);
    expect(date).toHaveAttribute('max', '2026-12-21');
    // jsdom has no picker to open, as an older browser hasn't.
    fireEvent.click(date);
    fireEvent.change(date, { target: { value: '2026-12-14' } });
    expect(sheet.getByText('Dec 14')).toBeInTheDocument();
    fireEvent.click(buttonIn(dialog()!, 'Save Game 3, lost'));
    expect(logged()).toMatchObject({
      chapter: 'game-3-monster-2',
      playedOn: '2026-12-14',
      houseRules: ['Detention amnesty'],
      players: [{ won: false }, { won: false }, { won: false }],
    });
    expect(screen.getByText('Game 3 lost. The path will wait for you.')).toHaveClass('bg-bg2');
    expect(map().querySelector('.animate-seal-stamp')).toBeNull();
    expect(stop(3)).toHaveAttribute('aria-expanded', 'true');
    // The result comes into view, the castle under it.
    expect(scrolled.mock.calls).toEqual([[undefined, { block: 'start' }]]);
  });

  it('keeps the Monster Box added last time', async () => {
    const { unmount } = await show([
      attempt(1, 'game-1', false, { day: '18', names: ['Ana', 'Ben'], houseRules: ['Detention amnesty'] }),
    ]);
    openSheet();
    expect(boxAdded()).toEqual([]);
    unmount();
    await show([
      attempt(2, 'game-1-monster-3', false, { day: '18', names: ['Ana', 'Ben'], houseRules: ['Detention amnesty'] }),
    ]);
    openSheet();
    expect(boxAdded()).toEqual(['Monster Box 3']);
    expect(checkbox('Detention amnesty')).toBeChecked();
  });

  it('stamps no seal for a win of a game already won', async () => {
    await show();
    fireEvent.click(stop(1));
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    expect(only('status')).toHaveTextContent('Game 1 won.');
    expect(map().querySelector('.animate-seal-stamp')).toBeNull();
  });

  it('needs two to four players, each with a name', async () => {
    await show();
    const sheet = openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Remove Player 2' }));
    expect(players(sheet)).toEqual(['Ana', 'Cy']);
    // Nobody comes off a table of two.
    expect(whoPlayed(sheet).queryByRole('button', { name: /^Remove/ })).toBeNull();
    rename(sheet, 1, '');
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveTextContent('Name at least 2 players');
    rename(sheet, 1, 'Dee');
    for (const n of [3, 4]) {
      fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Add player' }));
      rename(sheet, n - 1, `Friend ${n}`);
    }
    expect(boxes(sheet)).toHaveLength(4);
    expect(whoPlayed(sheet).queryByRole('button', { name: 'Add player' })).toBeNull();
    expect(saveButton()).toBeEnabled();
  });

  it('holds back a table of five the log already has', async () => {
    await show([attempt(1, 'game-1', false, { day: '18', names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eve'] })]);
    openSheet();
    fireEvent.click(radio('Won'));
    expect(saveButton()).toHaveTextContent('At most 4 players can play');
  });

  it('starts with empty boxes, leaves repeats out, and remembers who played', async () => {
    await show([]);
    const sheet = openSheet();
    expect(sheet.queryByText('Kept from last time')).toBeNull();
    expect(players(sheet)).toEqual(['', '']);
    fireEvent.click(radio('Won'));
    fireEvent.click(whoPlayed(sheet).getByRole('button', { name: 'Add player' }));
    rename(sheet, 0, ' Fay ');
    rename(sheet, 1, 'fay');
    expect(saveButton()).toHaveTextContent('Name at least 2 players');
    rename(sheet, 2, 'Gus');
    fireEvent.click(saveButton());
    expect(logged().players.map((p) => p.name)).toEqual(['Fay', 'Gus']);
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Fay', 'Gus']);
  });
});
