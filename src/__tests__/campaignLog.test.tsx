import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameResult } from '../components/CampaignResult';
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

// The owner's Hogwarts Battle campaign at Game end: the sheet that logs an attempt, and starting the campaign over.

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

let log: Omit<ReturnType<typeof fakeLog>, 'status' | 'pending'> & PlayLog;
const onGame = vi.fn<(n: number) => void>();
const onWin = vi.fn<(n: number) => void>();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  localStorage.clear();
  log = fakeLog();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  onGame.mockClear();
  onWin.mockClear();
  localStorage.clear();
});

const GAME = SHELF.find((g) => g.slug === 'hogwarts-battle')!;
/** Game end's question as the rules page holds it: the queued attempts outlive its own mounting. */
function End({ chapter, game = GAME }: { chapter: number; game?: typeof GAME }) {
  const [queued, setQueued] = useState<readonly string[]>([]);
  return (
    <GameResult
      game={game}
      chapter={chapter}
      queued={queued}
      onQueued={(id) => setQueued((was) => [...was, id])}
      onGame={onGame}
      onWin={onWin}
    />
  );
}
const page = (chapter = 3) => ownerPage(<End chapter={chapter} />, { log });

/** The campaign has never been started over. */
const never = { CampaignStart: () => ({ campaignStart: null }) };

/** The one element with `role`, failing on none or several. */
const only = (role: 'status' | 'alert') => {
  const found = document.querySelectorAll<HTMLElement>(`[role="${role}"]`);
  expect(found).toHaveLength(1);
  return found[0];
};
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const findEnd = (chapter = 3) => screen.findByRole('heading', { name: `How did Game ${chapter} end?` });

async function show(plays: ShownPlay[] = PLAYS, chapter = 3) {
  const spy = stubGraphql({ ...never, Plays: () => ({ plays }) });
  const view = render(page(chapter));
  await findEnd(chapter);
  return { ...view, spy };
}

/** Opens the sheet by the button, which logs the game on screen. */
const openSheet = () => {
  press(document, 'Log the result');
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
const logged = (): LoggedPlay => log.log.mock.calls[0][0];

describe('the sheet at Game end', () => {
  const ruleShare = (values: string[]) => ({ runOnly: { type: 'rule' as const, values } });

  it('lets a Monster Box be added to any game', async () => {
    await show(ONE, 1);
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
    await show(ONE, 1);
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
    render(ownerPage(<End chapter={3} game={{ ...GAME, houseRules: boxOnly }} />, { log }));
    await findEnd();
    const sheet = openSheet();
    expect(sheet.queryByText('House rules')).toBeNull();
    toggleBox(1);
    expect(sheet.getByText('House rules')).toBeInTheDocument();
  });

  it('numbers the Monster Boxes on their buttons', async () => {
    await show();
    const sheet = openSheet();
    const faces = sheet.getAllByRole('checkbox', { name: /Monster Box/ }).map((box) => box.nextElementSibling);
    expect(faces.map((face) => face!.textContent)).toEqual(['1', '2', '3', '4']);
  });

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
});

describe('what Game end waits for', () => {
  it('says when the plays don’t load, and tries again', async () => {
    let fail = true;
    stubGraphql({ ...never, Plays: () => (fail ? gqlError('The log is resting') : { plays: PLAYS }) });
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('The log is resting');
    expect(screen.queryByRole('button', { name: 'Log the result' })).toBeNull();
    fail = false;
    fireEvent.click(buttonIn(document, 'Try again'));
    await findEnd();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when it can’t tell when the campaign started', async () => {
    stubGraphql({ CampaignStart: () => gqlError('The clock stopped'), Plays: () => ({ plays: PLAYS }) });
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('The clock stopped');
  });
});

describe('starting a new campaign', () => {
  const confirm = () => within(screen.getByRole('dialog', { name: 'Start a new campaign?' }));
  const ask = () => fireEvent.click(buttonIn(document, 'New campaign'));
  const startOver = () =>
    act(() => Promise.resolve(fireEvent.click(confirm().getByRole('button', { name: 'Start over' }))));

  it('asks first, and Cancel leaves everything as it was', async () => {
    const { spy } = await show();
    ask();
    expect(confirm().getByText('The castle goes dark. Your old tries stay in the play log.')).toBeInTheDocument();
    fireEvent.click(confirm().getByRole('button', { name: 'Cancel' }));
    expect(dialog()).toBeNull();
    expect(operations(spy).map((o) => o.operationName)).not.toContain('StartCampaign');
    expect(buttonsIn(document, 'New campaign')).toHaveLength(1);
  });

  it('says so, and starts the next attempt with the same players', async () => {
    stubGraphql({ ...never, Plays: () => ({ plays: PLAYS }), StartCampaign: () => ({ startCampaign: 100 }) });
    render(page());
    await findEnd();
    ask();
    await startOver();
    expect(only('status')).toHaveTextContent('A new campaign has started.');
    expect(buttonsIn(document, 'New campaign')).toHaveLength(0);
    // The button that asked has gone, so focus moves to one that stays.
    expect(buttonIn(document, 'Log the result')).toHaveFocus();
    const sheet = openSheet();
    expect(players(sheet)).toEqual(['Ana', 'Ben', 'Cy']);
    expect(checked('checkbox')).toEqual([expect.stringMatching(/^Stack duplicates/)]);
    // The next sheet clears what was said.
    expect(screen.queryByText('A new campaign has started.')).toBeNull();
  });

  it('says when it could not start over, and tries again', async () => {
    let fail = true;
    stubGraphql({
      ...never,
      Plays: () => ({ plays: PLAYS }),
      StartCampaign: () => (fail ? gqlError('The box is stuck') : { startCampaign: 100 }),
    });
    render(page());
    await findEnd();
    ask();
    await startOver();
    expect(only('alert')).toHaveTextContent('The box is stuck');
    expect(buttonsIn(document, 'New campaign')).toHaveLength(1);
    fail = false;
    await act(() => Promise.resolve(fireEvent.click(buttonIn(document, 'Try again'))));
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(buttonsIn(document, 'New campaign')).toHaveLength(0);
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

  it('saves a win: every player won, and the picker is told to stamp the game', async () => {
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
    expect(onWin.mock.calls).toEqual([[3]]);
    expect(onGame).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('gameroom:player-names')!)).toEqual(['Ana', 'Ben', 'Cy']);
  });

  it('goes straight on to the next game when less motion is asked for', async () => {
    stubMatchMedia((query) => query.includes('reduced-motion'));
    await show();
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    expect(onGame.mock.calls).toEqual([[4]]);
    expect(onWin).not.toHaveBeenCalled();
  });

  it('says when an attempt waits on the phone', async () => {
    const { rerender } = await show();
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    log = { ...log, pending: [{ kind: 'log', play: logged() }], waiting: 1, status: () => 'queued' };
    await act(() => Promise.resolve(rerender(page())));
    expect(screen.getByText("A play waits on this phone, to send once it's online")).toBeInTheDocument();
  });

  it('says when the log never took the attempt', async () => {
    // Every play reads as refused, but only one this visit saved is said so.
    log.status = () => 'refused';
    await show();
    expect(screen.queryByText(/wasn't saved/)).toBeNull();
    openSheet();
    fireEvent.click(radio('Lost'));
    fireEvent.click(saveButton());
    expect(only('alert')).toHaveTextContent("A play wasn't saved: the log can't take it");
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
    // A loss leaves the picker where it is.
    expect(onWin).not.toHaveBeenCalled();
    expect(onGame).not.toHaveBeenCalled();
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

  it('stamps nothing for a win of a game already won, and goes on to the next', async () => {
    await show(PLAYS, 1);
    openSheet();
    fireEvent.click(radio('Won'));
    fireEvent.click(saveButton());
    expect(onWin).not.toHaveBeenCalled();
    expect(onGame.mock.calls).toEqual([[2]]);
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
    expect(screen.queryByRole('button', { name: 'New campaign' })).toBeNull();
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
