import { useRef, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import RowRulesSheet from '../components/RowRulesSheet';
import ScoreTable, { type Seat, type Square } from '../components/ScoreTable';
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { TEAM_TEXT } from '../components/timerClasses';
import { cells, fill, heads, key, keys, press, sheet, square } from './helpers/scoreSheet';

// The score sheet and its keys (ScoreKeys): what a square shows, each row's keys, Next, and typing.

const PLAIN: PadField = { id: 'plain', label: 'Plain points', short: 'Plain', input: 'number' };
const FIELDS: readonly PadField[] = [
  PLAIN,
  { id: 'under', label: 'Under', input: 'number', negative: true, icon: { glyph: 'star', tint: 'green' } },
  { id: 'few', label: 'Few', input: 'count', points: { each: 2 }, max: 3 },
  { id: 'tickets', label: 'Tickets', input: 'tickets', cars: 3 },
  { id: 'both', label: 'Both', input: 'set', points: { each: 7 }, set: ['plain', 'under'] },
  { id: 'bonus', label: 'Bonus', input: 'tick', points: { each: 10 } },
  { id: 'road', label: 'Road', input: 'holder', points: { each: 4 } },
  { id: 'deck', label: 'Deck', input: 'number', counted: true, points: { each: 0 } },
];

const onValue = vi.fn<() => void>();
const onDone = vi.fn<() => void>();
const onNew = vi.fn<() => void>();
const onOpen = vi.fn<(square: Square | null) => void>();

/** The sheet with squares that keep what is entered. */
function Sheet({
  fields = FIELDS,
  names = ['Ana', 'Ben'],
  seat = {},
  start = null,
  inline,
  lines = [],
}: {
  fields?: readonly PadField[];
  names?: string[];
  seat?: Partial<Seat>;
  start?: Square | null;
  inline?: boolean;
  lines?: readonly RuleLine[];
}) {
  const [open, setOpen] = useState<Square | null>(start);
  const [values, setValues] = useState<Record<string, string>[]>(names.map(() => ({})));
  const [road, setRoad] = useState<number | null>(null);
  return (
    <ScoreTable
      fields={fields}
      seats={names.map((name, i) => ({
        id: i,
        name,
        values: values[i]!,
        holds: road === i ? ['road'] : [],
        total: i,
        ...seat,
      }))}
      unit="points"
      rules={{ lines, slug: 'azul' }}
      open={open}
      onOpen={(to) => {
        onOpen(to);
        setOpen(to);
      }}
      onValue={(at, id, text) => {
        onValue();
        setValues((all) => all.map((v, i) => (i === at ? { ...v, [id]: text } : v)));
      }}
      onHold={(at, _, held) => setRoad(held ? at : null)}
      onDone={onDone}
      onNew={onNew}
      inline={inline}
    />
  );
}

const openSquare = () => {
  const open = within(sheet())
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true');
  return open.map((b) => b.getAttribute('aria-label')!.replace(/^[^,]*, /, ''))[0] ?? null;
};
const typeKeys = (...names: string[]) =>
  names.forEach((name) => fireEvent.keyDown(document.activeElement!, { key: name }));

let scroll: Mock<Element['scrollIntoView']>;
beforeEach(() => {
  scroll = vi.fn<Element['scrollIntoView']>();
  Element.prototype.scrollIntoView = scroll;
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
  vi.clearAllMocks();
});

describe('the sheet', () => {
  it('has a column a player, headed by their name and total, and a row a field', () => {
    render(<Sheet />);
    expect(heads()).toEqual(['Ana 0', 'Ben 1']);
    expect(
      within(sheet())
        .getAllByRole('rowheader')
        .map((h) => [h.textContent, h.getAttribute('aria-label')]),
    ).toEqual([
      ['Plain', 'Plain points'],
      ...['Under', 'Few', 'Tickets', 'Both', 'Bonus', 'Road', 'Deck'].map((n) => [n, n]),
    ]);
    expect(cells('Plain points')).toEqual(['', '']);
    expect(keys()).toBeNull();
  });

  it('draws a row’s icon, or its cars', () => {
    render(<Sheet />);
    const head = (name: string) => within(sheet()).getByRole('rowheader', { name });
    expect(head('Under').querySelector('svg')).not.toBeNull();
    expect(head('Plain points').querySelector('svg')).toBeNull();
    expect(head('Tickets').querySelector('[data-cars]')).not.toBeNull();
    expect(head('Few').querySelector('[data-cars]')).toBeNull();
  });

  it('shows each square’s points, and a counted row’s count', () => {
    render(<Sheet />);
    expect(square('Plain points', 'Ana')).toHaveAccessibleName('Empty, Plain points, Ana');
    fill('Plain points', '7', 'Ana');
    fill('Under', '-3', 'Ana');
    fill('Few', '2', 'Ana');
    expect(square('Few', 'Ana')).toHaveAccessibleName('4, Few, Ana');
    expect(['Plain points', 'Under', 'Few'].map((r) => cells(r)[0])).toEqual(['7', '−3', '4']);
  });

  it('shows the points of tickets, a bonus, a held row and a deck', () => {
    render(<Sheet />);
    fill('Tickets', '9-4', 'Ana');
    fill('Bonus', '+10', 'Ana');
    fill('Road', '+4', 'Ana');
    fill('Deck', '40', 'Ana');
    expect(['Tickets', 'Bonus', 'Road', 'Deck'].map((r) => cells(r)[0])).toEqual(['5', '10', '4', '40']);
  });

  it('moves the row one player holds from square to square', () => {
    render(<Sheet />);
    fill('Road', '+4', 'Ana');
    expect(cells('Road')).toEqual(['4', '']);
    fill('Road', '+4', 'Ben');
    expect(cells('Road')).toEqual(['', '4']);
    fill('Road', '0', 'Ben');
    expect(cells('Road')).toEqual(['', '']);
  });

  it('works out a set, with nothing to tap', () => {
    render(<Sheet />);
    const both = () => within(sheet()).getByRole('img', { name: /, Both, Ana, worked out$/ });
    expect(both()).toHaveAccessibleName('Empty, Both, Ana, worked out');
    fill('Plain points', '2', 'Ana');
    fill('Under', '1', 'Ana');
    expect(both()).toHaveAccessibleName('7, Both, Ana, worked out');
  });

  it('crowns the winner and gives each player a place, once there is one', () => {
    const { rerender } = render(<Sheet />);
    expect(within(sheet()).queryByRole('rowheader', { name: 'Place' })).toBeNull();
    expect(document.querySelector('.text-crown')).toBeNull();
    rerender(<Sheet seat={{ place: '1st', won: true }} />);
    expect(cells('Place')).toEqual(['1st', '1st']);
    expect(document.querySelectorAll('.text-crown')).toHaveLength(2);
  });

  it('shortens Player 1 to P1 past three players, and leaves names alone', () => {
    const names = (n: string[]) => {
      const { unmount } = render(<Sheet names={n} />);
      const shown = heads().map((h) => h.replace(/ \d+$/, ''));
      unmount();
      return shown;
    };
    expect(names(['Player 1', 'Player 2', 'Cy'])).toEqual(['Player 1', 'Player 2', 'Cy']);
    expect(names(['Player 1', 'Player 2', 'Cy', 'Player One'])).toEqual(['P1', 'P2', 'Cy', 'Player One']);
    expect(names(['Top Player 1', 'B', 'C', 'D'])).toEqual(['Top Player 1', 'B', 'C', 'D']);
  });

  it('is wider for more players and for long names, so it scrolls rather than squeezes', () => {
    const width = (fields: readonly PadField[], n: number, name = 'N') => {
      const { unmount } = render(<Sheet fields={fields} names={Array.from({ length: n }, () => name)} />);
      const w = sheet().style.minWidth;
      unmount();
      return w;
    };
    expect(width([PLAIN], 2)).toBe('15em');
    expect(width([PLAIN], 7)).toBe('26.25em');
    expect(width([{ ...PLAIN, short: undefined }], 2)).toBe('17em');
    expect(width([{ ...PLAIN, short: 'Nine char' }], 2)).toBe('15em');
    expect(width([PLAIN, { ...PLAIN, id: 'long', short: undefined }], 2)).toBe('17em');
    // the longest word of a name, up to a limit, past which it breaks
    expect(width([PLAIN], 2, 'Alexandria Jo')).toBe('18em');
    expect(width([PLAIN], 2, 'Wolfeschlegelsteinhausen')).toBe('19em');
  });

  it('keeps the names column as wide as its names, and a square clear of it', () => {
    render(<Sheet />);
    const columns = [...sheet().querySelectorAll('col')].map((c) => c.style.width);
    expect(columns).toEqual(['7em', '', '']);
    expect(square('Few', 'Ana').style.scrollMarginLeft).toBe('7em');
  });

  it('gives each player a color of their own', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    render(<Sheet names={names} />);
    const colors = [...sheet().querySelectorAll('[data-lint-input]')].map(
      (n) => TEAM_TEXT.filter((c) => n.classList.contains(c))[0],
    );
    expect(colors).toEqual([...TEAM_TEXT, TEAM_TEXT[0]]);
  });

  /** Whose columns are lit, and which rows' squares end them in round corners. */
  const lit = () => {
    const rows = [...sheet().querySelectorAll('tbody tr, tfoot tr')].map((r) => [...r.querySelectorAll('td')]);
    const heads = [...sheet().querySelectorAll('[data-lint-input]')].map((n) => n.parentElement!);
    return {
      heads: heads.map((h) => h.classList.contains('bg-surface')),
      squares: rows.map((r) => r.map((c) => c.classList.contains('bg-surface'))),
      rounded: rows.flatMap((r, i) => (r.every((c) => c.classList.contains('rounded-b-panel')) ? [i] : [])),
    };
  };
  it('lights the column being filled in, down to its last square', () => {
    render(<Sheet start={{ row: 0, seat: 1 }} />);
    const { heads, squares, rounded } = lit();
    expect(heads).toEqual([false, true]);
    expect(squares).toEqual(FIELDS.map(() => [false, true]));
    expect(rounded).toEqual([7]);
  });

  it('lights the winner’s once there is one, down to the place', () => {
    const { rerender } = render(<Sheet />);
    expect(lit()).toMatchObject({ heads: [false, false], rounded: [7] });
    rerender(<Sheet seat={{ place: '1st', won: true }} />);
    expect(lit()).toMatchObject({ heads: [true, true], rounded: [8] });
  });

  it('asks for a new game', () => {
    render(<Sheet />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});

describe('opening a square', () => {
  it.each([
    ['at the foot of a phone', undefined, true],
    ['under the sheet in a pop-up', true, false],
  ])('puts its keys %s', (_, inline, docked) => {
    render(<Sheet start={{ row: 0, seat: 0 }} inline={inline} />);
    expect(screen.getByTestId('score-keys').className.includes(':fixed')).toBe(docked);
  });

  /** Lays out the sheet and its keys, as jsdom doesn't. Says how far opening a square moves the page. */
  const moved = (at: { keys: [left: number, top: number]; sheetTop: number; squareBottom: number }, inline = false) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-testid="score-keys"]')) return new DOMRect(at.keys[0], at.keys[1], 280, 300);
      if (this.matches('td button')) return new DOMRect(100, at.squareBottom - 44, 80, 44);
      return new DOMRect(0, at.sheetTop, 390, 500);
    });
    const by = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    render(<Sheet inline={inline} />);
    fireEvent.click(square('Few', 'Ana'));
    return by.mock.calls;
  };

  it.each([
    ['not at all while the square is clear of the keys', { keys: [0, 500], sheetTop: 200, squareBottom: 500 }, []],
    ['by what the keys cover, and a gap', { keys: [0, 500], sheetTop: 200, squareBottom: 530 }, [[0, 42]]],
    ['nor while there is room between', { keys: [0, 600], sheetTop: 200, squareBottom: 530 }, []],
    ['by it too under the first column', { keys: [100, 500], sheetTop: 200, squareBottom: 530 }, [[0, 42]]],
    ['no further than the sheet’s top', { keys: [0, 500], sheetTop: 200, squareBottom: 900 }, [[0, 200]]],
    ['not at all with the keys beside the sheet', { keys: [700, 100], sheetTop: 200, squareBottom: 530 }, []],
  ] as const)('moves the page %s', (_, at, by) => {
    expect(moved({ ...at, keys: [...at.keys] })).toEqual(by);
  });

  it('leaves the page where it is in a pop-up', () => {
    expect(moved({ keys: [0, 500], sheetTop: 200, squareBottom: 530 }, true)).toEqual([]);
  });

  it('opens its keys, headed by its row, its player, its sum and its points', () => {
    render(<Sheet />);
    fireEvent.click(square('Few', 'Ben'));
    expect(screen.getByRole('group', { name: 'Few, Ben' })).toBe(keys());
    expect(keys()).toHaveTextContent('Few2 points each');
    expect(within(keys()).getByRole('status')).toHaveTextContent('0');
    press('3');
    expect(keys()).toHaveTextContent('Few3 × 2 points');
    expect(within(keys()).getByRole('status')).toHaveTextContent('6');
  });

  it('shows what a counted row counts, and a held card’s points', () => {
    render(<Sheet />);
    fill('Deck', '40', 'Ana');
    expect(within(keys()).getByRole('status')).toHaveTextContent('40');
    fill('Road', '+4', 'Ana');
    expect(within(keys()).getByRole('status')).toHaveTextContent('4');
  });

  it('closes on another tap', () => {
    render(<Sheet />);
    fireEvent.click(square('Few', 'Ana'));
    fireEvent.click(square('Few', 'Ana'));
    expect(keys()).toBeNull();
    expect(onOpen).toHaveBeenLastCalledWith(null);
  });

  it('takes focus, and keeps each square in view', () => {
    render(<Sheet />);
    expect(scroll).not.toHaveBeenCalled();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    fireEvent.click(square('Plain points', 'Ana'));
    expect(square('Plain points', 'Ana')).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    expect(scroll.mock.calls).toEqual([[{ block: 'nearest', inline: 'nearest' }]]);
    expect(scroll.mock.contexts).toEqual([square('Plain points', 'Ana')]);
    press('Next');
    expect(square('Under', 'Ana')).toHaveFocus();
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('shows no keys for a square that is not on the sheet', () => {
    const { unmount } = render(<Sheet start={{ row: 99, seat: 0 }} />);
    expect(keys()).toBeNull();
    unmount();
    render(<Sheet start={{ row: 0, seat: 5 }} />);
    expect(keys()).toBeNull();
  });
});

describe('the keys', () => {
  const names = () =>
    within(keys())
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  it('are the digits, Delete and Next, with the signs a row takes', () => {
    render(<Sheet />);
    fireEvent.click(square('Plain points', 'Ana'));
    expect(names()).toEqual([...digits, 'Delete', '0', 'Next']);
    fireEvent.click(square('Under', 'Ana'));
    expect(names()).toEqual(['Below zero', ...digits, 'Delete', '0', 'Next']);
    fireEvent.click(square('Tickets', 'Ana'));
    expect(names()).toEqual(['Ticket made', 'Ticket missed', ...digits, 'Delete', '0', 'Next']);
  });

  it('are one for each number where a row takes few, the one it has pressed', () => {
    render(<Sheet />);
    const pressed = () =>
      within(keys())
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);
    fireEvent.click(square('Few', 'Ana'));
    expect(names()).toEqual(['0', '1', '2', '3', 'Next']);
    expect(within(keys()).queryByRole('button', { pressed: true })).toBeNull();
    press('3', '2');
    expect(pressed()).toEqual(['2']);
    expect(openSquare()).toBe('Few, Ana');
    fireEvent.click(square('Bonus', 'Ana'));
    expect(names()).toEqual(['0', '+10', 'Next']);
    expect(pressed()).toEqual(['0']);
    fireEvent.click(square('Road', 'Ana'));
    expect(names()).toEqual(['0', '+4', 'Next']);
    press('+4');
    expect(pressed()).toEqual(['+4']);
  });

  it('are drawn, a sign or a mark where there is no number', () => {
    render(<Sheet start={{ row: 3, seat: 0 }} />);
    const marked = within(keys())
      .getAllByRole('button')
      .filter((b) => b.querySelector('path'));
    expect(marked.map((b) => b.getAttribute('aria-label'))).toEqual(['Ticket made', 'Ticket missed', 'Delete']);
    press('9', 'Ticket made', '4');
    expect(cells('Tickets')).toEqual(['13', '']);
  });

  it.each([
    ['one line for three or fewer', 2, 'grid-flow-col', false],
    ['two for four, Next filling the second', 3, 'grid-cols-3', true],
    ['two for five', 4, 'grid-cols-3', false],
    ['two for six, Next filling the second', 5, 'grid-cols-4', true],
  ])('take %s', (_, max, line, wide) => {
    render(<Sheet fields={[{ ...PLAIN, max }]} start={{ row: 0, seat: 0 }} />);
    const next = key('Next');
    expect(next.parentElement).toHaveClass(line);
    expect(next.classList.contains('col-span-2')).toBe(wide);
    press('1');
    const ringed = within(keys())
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ring-2'));
    expect(ringed).toEqual([key('1')]);
  });

  it('replace what a square opened on starts with', () => {
    render(<Sheet fields={[{ ...PLAIN, start: '5' }]} start={{ row: 0, seat: 0 }} />);
    press('2');
    expect(cells('Plain points')).toEqual(['2', '5']);
  });

  it('replace what a square just opened had, then add to it', () => {
    render(<Sheet />);
    fill('Plain points', '42', 'Ana');
    press('Delete');
    expect(cells('Plain points')).toEqual(['4', '']);
    fireEvent.click(square('Plain points', 'Ben'));
    fireEvent.click(square('Plain points', 'Ana'));
    press('9');
    expect(cells('Plain points')).toEqual(['9', '']);
  });
});

describe('Next', () => {
  it('goes down the column past a set, waiting after a tapped number, then to the next player', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    const seen = [openSquare()];
    const step = (...names: string[]) => {
      press(...names, 'Next');
      seen.push(openSquare());
    };
    step();
    step();
    step('1');
    step();
    step('+10');
    step('0');
    step();
    expect(seen).toEqual([
      'Plain points, Ana',
      'Under, Ana',
      'Few, Ana',
      'Tickets, Ana',
      'Bonus, Ana',
      'Road, Ana',
      'Deck, Ana',
      'Plain points, Ben',
    ]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('is Done on the last square, which closes the keys and finishes the sheet', () => {
    render(<Sheet start={{ row: 7, seat: 1 }} />);
    expect(within(keys()).queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(key('Done'));
    expect(keys()).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('starts the next player at the first row with something to enter', () => {
    render(<Sheet fields={[FIELDS[4]!, PLAIN]} start={{ row: 1, seat: 0 }} />);
    press('Next');
    expect(openSquare()).toBe('Plain points, Ben');
  });
});

describe('typing at a computer', () => {
  it('fills the open square, and Enter goes on', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    typeKeys('4', '2', '5', 'Backspace', 'Enter');
    expect(cells('Plain points')).toEqual(['42', '']);
    typeKeys('-', '3', 'Enter');
    expect(cells('Under')).toEqual(['−3', '']);
    expect(openSquare()).toBe('Few, Ana');
  });

  it('takes a ticket’s signs, a minus only below zero, and nothing else', () => {
    render(<Sheet start={{ row: 3, seat: 0 }} />);
    typeKeys('9', '-', '4', '+', '1');
    expect(cells('Tickets')).toEqual(['6', '']);
    fireEvent.click(square('Plain points', 'Ana'));
    typeKeys('-', '+', 'x', '7', 'F5', '5th');
    expect(cells('Plain points')).toEqual(['7', '']);
    fireEvent.click(square('Under', 'Ana'));
    onValue.mockClear();
    typeKeys('+', 'x');
    fireEvent.click(square('Tickets', 'Ana'));
    typeKeys('+x', 'x+');
    expect(onValue).not.toHaveBeenCalled();
    fireEvent.click(square('Under', 'Ana'));
    typeKeys('8');
    expect(cells('Under')).toEqual(['8', '']);
  });

  it('goes on after a click on the keys, which take no focus from the square', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    expect(fireEvent.mouseDown(key('4'))).toBe(false);
  });

  it('moves with the arrows, staying on the sheet, and Escape closes the keys', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    typeKeys('ArrowUp', 'ArrowLeft');
    expect(openSquare()).toBe('Plain points, Ana');
    typeKeys('ArrowRight');
    expect(openSquare()).toBe('Plain points, Ben');
    typeKeys('ArrowRight', 'ArrowDown');
    expect(openSquare()).toBe('Under, Ben');
    typeKeys('ArrowDown', 'ArrowDown', 'ArrowDown');
    expect(openSquare()).toBe('Bonus, Ben');
    typeKeys('ArrowUp', 'ArrowLeft');
    expect(openSquare()).toBe('Tickets, Ana');
    fireEvent.click(square('Deck', 'Ana'));
    typeKeys('ArrowDown');
    expect(openSquare()).toBe('Deck, Ana');
    typeKeys('Escape');
    expect(keys()).toBeNull();
  });

  it('keeps Escape from the pop-up around it, but no other key', () => {
    const heard = vi.fn<(key: string) => void>();
    const listen = (e: KeyboardEvent) => heard(e.key);
    document.addEventListener('keydown', listen);
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    typeKeys('ArrowRight', 'Escape');
    document.removeEventListener('keydown', listen);
    expect(heard.mock.calls).toEqual([['ArrowRight']]);
  });

  it('closes on a tap on empty space, keeping what was typed, but not on the keys or under a pop-up', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    typeKeys('4', '2');
    fireEvent.pointerUp(screen.getByTestId('score-keys'));
    fireEvent.pointerUp(square('Under', 'Ana'));
    fireEvent.click(screen.getByRole('button', { name: 'Few, how it scores' }));
    fireEvent.pointerUp(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Close Few' }));
    expect(openSquare()).toBe('Plain points, Ana');
    fireEvent.pointerUp(document.body);
    expect(keys()).toBeNull();
    expect(cells('Plain points')).toEqual(['42', '']);
    fireEvent.pointerUp(document.body);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('closes on a tap beside it in the pop-up it is in', () => {
    render(
      <div role="dialog">
        <p>Beside</p>
        <Sheet start={{ row: 0, seat: 0 }} inline />
      </div>,
    );
    fireEvent.pointerUp(screen.getByText('Beside'));
    expect(keys()).toBeNull();
  });

  it('leaves a card’s own keys, and the browser’s shortcuts, alone', () => {
    render(<Sheet start={{ row: 5, seat: 0 }} />);
    typeKeys('1');
    fireEvent.click(square('Road', 'Ana'));
    typeKeys('1');
    expect(onValue).not.toHaveBeenCalled();
    expect([cells('Bonus'), cells('Road')]).toEqual([
      ['', ''],
      ['', ''],
    ]);
    fireEvent.click(square('Plain points', 'Ana'));
    const cell = square('Plain points', 'Ana');
    for (const held of ['metaKey', 'ctrlKey', 'altKey']) fireEvent.keyDown(cell, { key: '1', [held]: true });
    expect(cells('Plain points')).toEqual(['', '']);
    // A key it takes is the sheet's alone; one it doesn't is still the browser's.
    expect(fireEvent.keyDown(cell, { key: '1' })).toBe(false);
    expect(fireEvent.keyDown(cell, { key: 'Tab' })).toBe(true);
  });
});

describe('a row read off the board’s track', () => {
  it('says so ahead of the rules that moved its marker', () => {
    const field: PadField = { id: 't', label: 'Score track', input: 'number', track: true, note: 'Where it ended' };
    const pop = (lines: RuleLine[]) => (
      <RowRulesSheet field={field} worth="" lines={lines} slug="azul" onClose={vi.fn()} />
    );
    const { rerender } = render(pop([{ text: 'A tile scores 1 point.' }]), { wrapper: MemoryRouter });
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Where it ended.What moved it during playA tile scores 1 point.',
    );
    rerender(pop([]));
    expect(screen.getByRole('dialog')).toHaveTextContent(/Where it ended\.$/);
  });
});

describe('a row’s name', () => {
  const about = (label: string) => screen.queryByRole('button', { name: `${label}, how it scores` });

  it('opens the rules about that row, over the sheet', () => {
    const lines = [{ text: 'Each road is worth 4 points.' }, { text: 'Most points wins.', outcome: 'win' as const }];
    render(<Sheet lines={lines} start={{ row: 0, seat: 1 }} />);
    fireEvent.click(about('Road')!);
    const rules = screen.getByRole('dialog', { name: 'Road' });
    expect(within(rules).getAllByRole('listitem')).toHaveLength(1);
    expect(rules).toHaveTextContent('Each road is worth 4 points.');
    fireEvent.click(within(rules).getByRole('button', { name: 'Close Road' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // The square being filled in is still open.
    expect(openSquare()).toBe('Plain points, Ben');
  });

  it('heads its rules with its picture, and leaves out what one is worth when they say it', () => {
    render(<Sheet lines={[{ text: 'Each Few scores twice.' }, { text: 'Under: score 1 point.' }]} />);
    fireEvent.click(about('Few')!);
    const few = screen.getByRole('dialog', { name: 'Few' });
    expect(few).not.toHaveTextContent('2 points each');
    const pictures = few.querySelectorAll('svg').length;
    fireEvent.click(within(few).getByRole('button', { name: 'Close Few' }));
    fireEvent.click(about('Under')!);
    const under = screen.getByRole('dialog', { name: 'Under' });
    expect(under.querySelectorAll('svg')).toHaveLength(pictures + 1);
  });

  it('says what one is worth when no rule is about it, and is plain words when nothing is known', () => {
    render(<Sheet />);
    fireEvent.click(about('Few')!);
    expect(screen.getByRole('dialog', { name: 'Few' })).toHaveTextContent('2 points each');
    expect(screen.queryByRole('list')).toBeNull();
    expect(about('Plain')).toBeNull();
    expect([...sheet().querySelectorAll('.underline')].map((n) => n.textContent)).toEqual(['Few', 'Both']);
    expect(screen.getByRole('rowheader', { name: 'Plain points' })).toHaveTextContent('Plain');
  });
});

describe('a panel in place of the keys', () => {
  const FEW_ROWS = FIELDS.slice(0, 2);
  /** The sheet with a panel for its open square, and a name to tap. */
  function Panelled({ start = null, onPick }: { start?: Square | null; onPick?: (seat: number) => void }) {
    const [open, setOpen] = useState<Square | null>(start);
    const ref = useRef<HTMLDivElement>(null);
    return (
      <ScoreTable
        fields={FEW_ROWS}
        seats={['Ana', 'Ben'].map((name, id) => ({ id, name, values: {}, holds: [], total: id, won: id === 1 }))}
        unit="points"
        rules={{ lines: [], slug: 'azul' }}
        open={open}
        onOpen={(to) => {
          onOpen(to);
          setOpen(to);
        }}
        onNew={onNew}
        panel={{ keys: open && <div ref={ref} tabIndex={-1} data-testid="panel" />, ref }}
        onPick={onPick}
      />
    );
  }
  const panel = () => screen.queryByTestId('panel');

  it('takes the focus without moving the page, and hands it back the same way', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<Panelled start={{ row: 0, seat: 0 }} />);
    expect(panel()).toHaveFocus();
    expect(keys()).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(square('Plain points', 'Ana')).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
  });

  it('leaves the focus where it has already gone', () => {
    render(<Panelled start={{ row: 0, seat: 0 }} />);
    const fresh = screen.getByRole('button', { name: 'New game' });
    fresh.focus();
    fireEvent.click(square('Plain points', 'Ana'));
    expect(panel()).toBeNull();
    expect(fresh).toHaveFocus();
  });

  it('hears Escape only while it is open', () => {
    render(<Panelled />);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(square('Plain points', 'Ana'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onOpen.mock.calls).toEqual([[{ row: 0, seat: 0 }], [null]]);
  });

  it('stops hearing Escape once the sheet is gone', () => {
    const { unmount } = render(<Panelled start={{ row: 0, seat: 0 }} />);
    unmount();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('leaves its square no keys to type', () => {
    render(<Panelled start={{ row: 0, seat: 0 }} />);
    fireEvent.keyDown(square('Plain points', 'Ana'), { key: 'ArrowDown' });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('highlights the winner while no player is picked and no square is open', () => {
    render(<Panelled onPick={vi.fn<(seat: number) => void>()} />);
    const lit = () => ['Ana0', 'Ben1'].map((name) => screen.getByRole('button', { name }).getAttribute('aria-pressed'));
    expect(lit()).toEqual(['false', 'true']);
    fireEvent.click(square('Plain points', 'Ana'));
    expect(lit()).toEqual(['true', 'false']);
  });
});

describe('the sheet’s own keys', () => {
  it('are typed on the open square alone, which hears its own Escape', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    fireEvent.keyDown(square('Under', 'Ben'), { key: '5' });
    expect(cells('Plain points')).toEqual(['', '']);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('never take the focus back once it has left', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    square('Plain points', 'Ana').blur();
    fireEvent.click(square('Plain points', 'Ana'));
    expect(keys()).toBeNull();
    expect(document.body).toHaveFocus();
  });

  it('take no focus themselves', () => {
    render(<Sheet start={{ row: 0, seat: 0 }} />);
    expect(keys()).not.toHaveAttribute('tabindex');
  });
});

describe('a row’s name', () => {
  const name = (row: string) => within(sheet()).getByRole('rowheader', { name: row });
  const sample = (pictures?: Record<string, ReactNode>) =>
    render(
      <ScoreTable
        fields={[PLAIN, FIELDS[2]!]}
        seats={[{ id: 0, name: 'Ana', values: {}, holds: [], total: 0 }]}
        unit="points"
        rules={{ lines: [], slug: 'azul' }}
        open={null}
        onOpen={onOpen}
        onNew={onNew}
        pictures={pictures}
      />,
    );

  it('keeps no space for a picture it has none of', () => {
    sample();
    expect(name('Plain points').querySelector('.size-7')).toBeNull();
  });

  it('is underlined only where it opens its rules', () => {
    sample();
    expect(within(name('Plain points')).queryByRole('button')).toBeNull();
    expect(name('Plain points').querySelector('.underline')).toBeNull();
    expect(within(name('Few')).getByRole('button').querySelector('.underline')).not.toBeNull();
  });

  it('stands a little further from a picture that changes with the game', () => {
    const apart = () => ['Plain points', 'Few'].map((row) => name(row).querySelector('.gap-1\\.5') !== null);
    sample();
    expect(apart()).toEqual([false, false]);
    cleanup();
    sample({ plain: <i data-testid="wall" /> });
    expect(apart()).toEqual([true, true]);
    expect(within(name('Plain points')).getByTestId('wall')).toBeInTheDocument();
  });
});
