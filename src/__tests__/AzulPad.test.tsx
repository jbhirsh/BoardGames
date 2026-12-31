import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AzulPad from '../components/AzulPad';
import * as tableSound from '../client/tableSound';
import { SCORE_PICTURES } from '../../test-fixtures/scorePictures';
import { CollectionFixture } from './helpers/GamesFixture';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';
import { cells, heads, keys, rowNames, ruleHeadings, sheet, square, totals, winners } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';

// Azul's pad: a wall to tap for each player's round, then the sheet and the end.

const KEY = 'gameroom:score:pad:azul';
const save = (...players: Record<string, string>[]) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({
      players: players.map((values, id) => ({ id, name: ['Ana', 'Ben', 'Cy'][id], values })),
      started: true,
    }),
  );
const show = (log = fakeLog()) => {
  render(
    <CollectionFixture>
      <MemoryRouter>{withPadLog(<AzulPad ruleLines={() => []} />, log)}</MemoryRouter>
    </CollectionFixture>,
  );
  startPad();
  return log;
};
/** A button by its name. By selector, as asking by role reads every one of a wall's 33. */
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
const click = (name: string) => fireEvent.click(button(name));
/** A space of the open wall, by its row and column from 1. */
const space = (row: number, col: number) =>
  keys().querySelector<HTMLButtonElement>(`button[aria-label*=", row ${row}, column ${col}"]`)!;
const tap = (row: number, col: number) => fireEvent.click(space(row, col));
const floor = (n: number) => keys().querySelector<HTMLButtonElement>(`button[aria-label^="Floor space ${n},"]`)!;
const wallOf = () => (keys() ? keys().getAttribute('aria-label') : null);
const sumLine = () => keys().querySelector('output')!.previousElementSibling!.lastElementChild!.textContent;
const points = () => keys().querySelector('output')!.textContent;
/** Four of the first row's five, then the fifth: the end. */
const NEARLY = { round1: '0,-,-,-,-|0!', round2: '1,-,-,-,-|0!', round3: '2,-,-,-,-|0!', round4: '3,-,-,-,-|0!' };
const IDLE = Object.fromEntries(Object.keys(NEARLY).map((id) => [id, '-,-,-,-,-|0!']));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(tableSound, 'playFanfare').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('a player’s round', () => {
  it('opens on the first player’s wall, which takes the focus', () => {
    show();
    expect(wallOf()).toBe('Round 1, Player 1');
    expect(keys()).toHaveFocus();
    // Not a stop for the Tab key, and at the foot of a phone.
    expect(keys()).toHaveAttribute('tabindex', '-1');
    expect(keys().className).toContain(':fixed');
    expect(sumLine()).toBe('Tap the tiles you just placed.');
    expect(rowNames()).toEqual(['Round 1']);
  });

  it('scores each tile as it’s tapped, and shows the sum', () => {
    show();
    tap(1, 2);
    expect(space(1, 2)).toHaveAttribute('aria-pressed', 'true');
    expect([sumLine(), points()]).toEqual(['1 point', '1']);
    tap(2, 2);
    expect([sumLine(), points(), totals()[0]]).toEqual(['1 + 2 points', '3', '3']);
    fireEvent.click(floor(3));
    expect([sumLine(), points()]).toEqual(['1 + 2 − 4, stops at 0', '0']);
    // The last filled floor space empties itself.
    fireEvent.click(floor(3));
    expect([sumLine(), points()]).toEqual(['1 + 2 − 2 points', '1']);
    fireEvent.click(floor(1));
    expect(keys().querySelectorAll('[aria-label^=Floor][aria-pressed=true]')).toHaveLength(1);
  });

  it('says what the floor line costs, and 1 + 1 in points', () => {
    show();
    const cost = () => screen.getByText('Floor line').nextElementSibling!.textContent;
    expect(cost()).toBe('');
    expect(floor(5)).toHaveTextContent('−2');
    fireEvent.click(floor(5));
    expect([cost(), sumLine()]).toEqual(['−8', '−8, stops at 0']);
    fireEvent.click(floor(5));
    tap(1, 1);
    tap(2, 2);
    // Four floor spaces are left filled: 6.
    expect(sumLine()).toBe('1 + 1 − 6, stops at 0');
    fireEvent.click(floor(1));
    fireEvent.click(floor(1));
    expect([sumLine(), cost()]).toEqual(['1 + 1 points', '']);
  });

  it('takes one tile a row: another moves it, and the same one lifts it', () => {
    show();
    tap(1, 2);
    tap(1, 4);
    expect([space(1, 2), space(1, 4)].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    tap(1, 4);
    expect(space(1, 4)).toHaveAttribute('aria-pressed', 'false');
    expect(cells('Round 1')[0]).toBe('0');
  });

  it('shows both ways a tile links beside its row', () => {
    save({ round1: '0,1,-,-,-|0!' }, { round1: '-,-,-,-,-|0!' });
    show();
    click('Score round 2');
    tap(1, 2);
    expect([sumLine(), points()]).toEqual(['4 points', '4']);
    expect(space(1, 2).parentElement).toHaveTextContent(/^2 \+ 24$/);
    tap(1, 3);
    expect(space(1, 3).parentElement).toHaveTextContent(/^1$/);
  });

  it('locks the tiles earlier rounds placed', () => {
    save({ round1: '0,-,-,-,-|0!' }, { round1: '-,-,-,-,-|0!' });
    show();
    click('Score round 2');
    const old = space(1, 1);
    expect(old).toBeDisabled();
    expect(old).toHaveAccessibleName('blue, row 1, column 1, already on the wall');
    tap(2, 1);
    expect(space(2, 1).parentElement).toHaveTextContent(/^2$/);
    tap(1, 2);
    expect(space(1, 2).parentElement).toHaveTextContent(/^2$/);
    expect(keys().querySelectorAll('[data-picture^=azul-tile]')).toHaveLength(3);
  });

  it('draws each tile and empty space from the picture library', () => {
    show();
    const drawn = [...keys().querySelectorAll('img')].map((img) => img.dataset.picture!);
    expect(drawn).toHaveLength(25);
    tap(1, 1);
    const names = new Set(SCORE_PICTURES.map((p) => p.name));
    const all = [...drawn, 'azul-tile-blue', 'azul-tile-yellow', 'azul-tile-red', 'azul-tile-black', 'azul-tile-white'];
    expect(all.filter((name) => !names.has(name))).toEqual([]);
    expect(space(1, 1).querySelector('img')).toHaveAttribute('data-picture', 'azul-tile-blue');
  });
});

it('draws the wall in plain colors while there are no pictures', () => {
  render(
    <MemoryRouter>
      <AzulPad ruleLines={() => []} />
    </MemoryRouter>,
  );
  startPad();
  tap(1, 1);
  const looks = [space(1, 1), space(1, 2)].map((b) => b.querySelector('span')!.className);
  expect(looks[0]).toMatch(/text-azul-blue size-full/);
  expect(looks[1]).toMatch(/text-azul-yellow .*size-4/);
});

describe('going round the table', () => {
  it('is Next, then Done, which adds the next round', () => {
    show();
    tap(1, 1);
    click('Next');
    expect(wallOf()).toBe('Round 1, Player 2');
    expect(keys()).toHaveFocus();
    click('Done');
    expect(keys()).toBeNull();
    expect(rowNames()).toEqual(['Round 1', 'Round 2']);
    expect(cells('Round 1')).toEqual(['1', '0']);
    click('Score round 2');
    expect(wallOf()).toBe('Round 2, Player 1');
    expect(keys().firstElementChild).toHaveTextContent('Player 1, round 2');
    expect(button('Score round 2')).toBeUndefined();
  });

  it('waits for Next, whatever was tapped first', () => {
    show();
    tap(1, 1);
    click('Next');
    tap(1, 1);
    fireEvent.pointerUp(document.body);
    expect(keys()).toBeNull();
    expect(cells('Round 1')).toEqual(['1', '1']);
    expect(rowNames()).toEqual(['Round 1']);
    click('Score round 1');
    expect(wallOf()).toBe('Round 1, Player 2');
  });

  it('closes on Escape and hands the focus back to the square', () => {
    show();
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(keys()).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(keys()).toBeNull();
    expect(square('Round 1')).toHaveFocus();
  });

  it('leaves Escape to a pop-up over the wall', () => {
    show();
    const popup = document.body.appendChild(document.createElement('div'));
    popup.setAttribute('role', 'dialog');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    popup.remove();
    expect(keys()).not.toBeNull();
  });

  it('highlights a player whose name is tapped, and shows their walls beside the rounds', () => {
    save({ round1: '0,-,-,-,-|0!' }, { round1: '4,-,-,-,-|0!' });
    show();
    const pressed = () =>
      within(sheet())
        .getAllByRole('columnheader')
        .map((h) => within(h).getByRole('button').getAttribute('aria-pressed'));
    const walls = () => [...sheet().querySelectorAll('tbody svg')].map((s) => s.getAttribute('aria-label'));
    expect([pressed(), walls()]).toEqual([['true', 'false'], ['Ana’s wall after round 1']]);
    fireEvent.click(square('Round 1', 'Ana'));
    fireEvent.click(within(sheet()).getByRole('button', { name: /^Ben/ }));
    expect(keys()).toBeNull();
    expect([pressed(), walls()]).toEqual([['false', 'true'], ['Ben’s wall after round 1']]);
    expect(sheet().querySelector('.text-azul-white')).toHaveAttribute('x', '20');
    expect(sheet().querySelector('tbody svg')!.lastElementChild).toHaveAttribute('y', '20');
    // It stays with whoever's wall was last open.
    fireEvent.click(square('Round 1', 'Ana'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(pressed()).toEqual(['true', 'false']);
    // A round nobody has played yet shows a tile.
    expect(sheet().querySelectorAll('tbody [data-picture="azul-tile-blue"]')).toHaveLength(1);
  });

  it('scores later rounds again when an early one is fixed, and keeps their tiles', () => {
    save({ round1: '0,-,-,-,-|0!', round2: '1,-,-,-,-|0!' }, { round1: '-,-,-,-,-|0!', round2: '-,-,-,-,-|0!' });
    show();
    expect(cells('Round 2')[0]).toBe('2');
    fireEvent.click(square('Round 1', 'Ana'));
    tap(1, 2);
    expect(cells('Round 2')[0]).toBe('0');
    tap(1, 1);
    expect([cells('Round 1')[0], cells('Round 2')[0]]).toEqual(['1', '2']);
    // It was finished once, so the game carries on from where it was.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(button('Score round 3')).toBeInTheDocument();
  });
});

describe('the end', () => {
  const FULL = { ...NEARLY, round5: '4,-,-,-,-|0!' };
  const DONE = { ...IDLE, round5: '-,-,-,-,-|0!' };
  /** Ends a game that waits only for Ben. */
  const finish = () => {
    click('Score round 5');
    click('Done');
  };

  it('comes with the first full row: bonuses, the winner, and the play logged once', () => {
    save(FULL, IDLE);
    const log = show();
    finish();
    expect(rowNames().slice(-4)).toEqual(['Full rows', 'Full columns', 'Full colors', 'Place']);
    expect(['Full rows', 'Full columns', 'Full colors'].map((row) => cells(row)[0])).toEqual(['2', '', '']);
    // 1 + 2 + 3 + 4 + 5, and 2 for the row.
    expect([totals(), winners()]).toEqual([['17', '0'], ['Ana']]);
    // The winner's column, though Ben scored last.
    expect(within(sheet()).getByRole('button', { name: /^Ana/ })).toHaveAttribute('aria-pressed', 'true');
    expect(cells('Place')).toEqual(['1st', '2nd']);
    expect(screen.queryByText(/tie/)).toBeNull();
    expect([...sheet().querySelectorAll<HTMLElement>('[data-picture]')].map((p) => p.dataset.picture)).toEqual([
      'azul-rows',
      'azul-columns',
      'azul-colors',
    ]);
    expect(screen.getByText('Ana wins.')).toBeInTheDocument();
    expect(tableSound.playFanfare).toHaveBeenCalledTimes(1);
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Ana', score: 17, won: true },
        { name: 'Ben', score: 0, won: false },
      ],
    ]);
  });

  it('waits for everyone to finish the round', () => {
    save(FULL, IDLE);
    show();
    expect(screen.queryByText('Ana wins.')).toBeNull();
    click('Score round 5');
    expect(wallOf()).toBe('Round 5, Ben');
  });

  it('plays no fanfare again on a reload', () => {
    save(FULL, DONE);
    show();
    expect(screen.getByText('Ana wins.')).toBeInTheDocument();
    expect(tableSound.playFanfare).not.toHaveBeenCalled();
  });

  it('adds 7 for a column and 10 for a color', () => {
    // Blue down the diagonal, the first row, then the first column.
    const all = { round1: '0,1,2,3,4|0!', round2: '1,0,0,0,0|0!', round3: '2,-,-,-,-|0!', round4: '3,-,-,-,-|0!' };
    save({ ...FULL, ...all }, DONE);
    show();
    expect(['Full rows', 'Full columns', 'Full colors'].map((row) => cells(row)[0])).toEqual(['2', '7', '10']);
  });

  it('frames each round’s little wall, so its button shows where the spaces are faint', () => {
    save(FULL, IDLE);
    show();
    const wall = sheet().querySelector('svg[aria-label="Ana’s wall after round 1"]');
    expect(wall?.getAttribute('viewBox')).toBe('-2 -2 28 28');
    const frame = wall?.firstElementChild;
    expect(['x', 'y', 'width', 'height', 'rx', 'fill', 'class'].map((a) => frame?.getAttribute(a))).toEqual([
      '-1.5',
      '-1.5',
      '27',
      '27',
      '3',
      'none',
      'stroke-text3',
    ]);
  });

  it('edits the same play when a round is fixed after it', () => {
    save(FULL, IDLE);
    const log = show();
    finish();
    fireEvent.click(square('Round 1', 'Ben'));
    expect(sheet().querySelector('svg[aria-label="Ben’s wall after round 1"]')).not.toBeNull();
    tap(1, 1);
    click('Done');
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.edit).toHaveBeenCalledTimes(1);
    const [[first], [fixed]] = [log.log.mock.calls[0], log.edit.mock.calls[0]];
    expect(fixed.id).toBe(first.id);
    expect(fixed.players[1]).toEqual({ name: 'Ben', score: 1, won: false });
  });

  it('carries on when a fix takes the full row back', () => {
    save(FULL, IDLE);
    show();
    finish();
    fireEvent.click(square('Round 5', 'Ana'));
    expect(screen.queryByText('Ana wins.')).toBeNull();
    tap(1, 5);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(button('Score round 6')).toBeInTheDocument();
    expect(rowNames()).not.toContain('Full rows');
  });

  it('comes sooner when an early round is fixed, and leaves later rounds out', () => {
    save({ ...FULL, round3: '-,-,-,-,-|0!', round6: '-,0,-,-,-|0!' }, { ...DONE, round6: '-,-,-,-,0|0!' });
    show();
    expect(button('Score round 7')).toBeDefined();
    fireEvent.click(square('Round 3', 'Ana'));
    tap(1, 3);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(rowNames()).not.toContain('Round 6');
    expect([totals(), winners()]).toEqual([['17', '0'], ['Ana']]);
  });

  it('breaks a tie on full rows', () => {
    // Ben: four down the first column, then two beside them and one alone.
    save(FULL, { ...DONE, round1: '0,0,0,0,-|0!', round2: '1,1,-,-,4|0!' });
    show();
    expect([totals(), winners()]).toEqual([['17', '17'], ['Ana']]);
    expect(screen.getByText('Ana and Ben tie on 17 points, broken on full rows: Ana 1, Ben 0.')).toBeInTheDocument();
  });

  it('shares the win where full rows are tied too', () => {
    save(FULL, FULL, DONE);
    show();
    expect(winners()).toEqual(['Ana', 'Ben']);
    expect(screen.getByText('Ana and Ben win.')).toBeInTheDocument();
    expect(
      screen.getByText('Ana and Ben tie on 17 points and every tie-break, so they share 1st place.'),
    ).toBeInTheDocument();
  });

  it('starts over with the same players and a new play', () => {
    save(FULL, DONE);
    localStorage.setItem('gameroom:plays:current:azul/', '{}');
    show();
    click('New game');
    click('Start over');
    expect(screen.getAllByRole('textbox').map((b) => (b as HTMLInputElement).value)).toEqual(['Ana', 'Ben']);
    expect(localStorage.getItem('gameroom:plays:current:azul/')).toBeNull();
    startPad();
    expect(heads()).toEqual(['Ana 0', 'Ben 0']);
    expect(wallOf()).toBe('Round 1, Ana');
  });
});

it('gives a game carried over from the old pad a play of its own', () => {
  save({ track: '30' }, { track: '22' });
  localStorage.setItem('gameroom:plays:current:azul/', '{"id":"old"}');
  show();
  expect(localStorage.getItem('gameroom:plays:current:azul/')).toBeNull();
});

it('keeps a finished game’s play through a reload', () => {
  save({ round1: '0,-,-,-,-|0!' }, {});
  localStorage.setItem('gameroom:plays:current:azul/', '{"id":"this"}');
  show();
  expect(localStorage.getItem('gameroom:plays:current:azul/')).toBe('{"id":"this"}');
});

it('says how a round scores, from its name', () => {
  save({}, {});
  show();
  click('Round 1, how it scores');
  const rules = within(screen.getByRole('dialog', { name: 'Round 1' }));
  expect(rules.getByText(/^A tile alone scores 1/)).toBeInTheDocument();
  expect(document.querySelector('[role=dialog] [data-picture]')).toHaveAttribute('data-picture', 'azul-tile-blue');
});

it('names a player left blank by their seat', () => {
  localStorage.setItem(
    KEY,
    JSON.stringify({ players: [' Ana ', ' '].map((name, id) => ({ id, name, values: {} })), started: true }),
  );
  show();
  expect(heads()).toEqual(['Ana 0', 'Player 2 0']);
});

it('keeps the names of a game half scored on the old pad, from round 1', () => {
  save({ track: '30', rows: '1' }, { track: '22' });
  show();
  expect([heads(), rowNames()]).toEqual([['Ana 0', 'Ben 0'], ['Round 1']]);
  expect(button('Score round 1')).toBeInTheDocument();
});

it('fits the sheet over the wall by the wall’s own height, as it changes', () => {
  let resized = () => {};
  const observe = vi.fn<(el: Element) => void>();
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(run: () => void) {
        resized = run;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  show();
  const over = sheet().parentElement!;
  expect(over.style.getPropertyValue('--panel')).toBe('400px');
  expect(observe).toHaveBeenCalledWith(keys());
  height.mockReturnValue(450);
  act(resized);
  expect(over.style.getPropertyValue('--panel')).toBe('450px');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(disconnect).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('heads its rules with the rows they are about, before the names and beside the sheet', () => {
  const lines = [
    'Gain 7 points for each complete vertical line of 5 tiles.',
    'A new wall tile that links with others scores immediately.',
    'Gain 2 points for each complete horizontal line of 5 tiles.',
    'Gain 10 points for each such color.',
  ].map((text) => ({ text }));
  render(<MemoryRouter>{withPadLog(<AzulPad ruleLines={() => lines} />, fakeLog())}</MemoryRouter>);
  const headings = ['Rounds', 'Full rows', 'Full columns', 'Full colors'];
  expect(ruleHeadings()).toEqual(headings);
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(ruleHeadings()).toEqual(headings);
});

describe('a closer look at a round’s wall', () => {
  it('opens from a played round’s picture, and closes', async () => {
    save(NEARLY, IDLE);
    show();
    fireEvent.click(button('Enlarge Ana’s wall after round 2'));
    const zoom = screen.getByRole('dialog', { name: 'Ana, round 2' });
    expect(zoom.querySelectorAll('[data-tiled]')).toHaveLength(2);
    fireEvent.click(within(zoom).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
