import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import LineEditor from '../components/LineEditor';
import { rowsOf, type EditKind, type Row } from '../utils/cardEdit';
import type { ScoringJson, SetupCardJson } from '../data/gameCards';

// The review sheet's line editor on its own (#517): the hint, the handles, dragging and the arrow keys, the notes.

const SRC = { sources: [{ book: 1, page: 4, quote: 'Deal five tiles' }] };
const SCORING: ScoringJson = {
  rules: [
    { id: 'r1', text: 'One', counts: null, outcome: null, ...SRC },
    { id: 'r2', text: 'Two', counts: null, outcome: null, ...SRC },
    { id: 'r3', text: 'Three', counts: [3], outcome: 'win', ...SRC },
  ],
};
const SETUP: SetupCardJson = {
  counts: [2, 3],
  levels: true,
  lines: [{ id: 's1', text: ['Deal ', { n: '5' }, ' tiles.'], counts: [2], level: 'new', starts: true, ...SRC }],
};

const onChange = vi.fn();
const onAdd = vi.fn();

/** The editor with its rows held, as the review sheet holds them. */
function Held({ kind, start, fresh }: { kind: EditKind; start: Row[]; fresh: string | null }) {
  const [rows, setRows] = useState(start);
  return (
    <LineEditor
      kind={kind}
      rows={rows}
      counts={[2, 3]}
      onChange={(next) => {
        onChange(next.map((r) => r.key));
        setRows(next);
      }}
      onAdd={onAdd}
      fresh={fresh}
    />
  );
}
const scoring = (fresh: string | null = null) => (
  <Held kind="scoring" start={rowsOf('scoring', SCORING)} fresh={fresh} />
);
const handle = (n: number) => screen.getByRole('button', { name: `Move Rule ${n}` });
const lines = () => screen.getAllByRole('listitem');
const BELOW = 'shadow-[inset_0_-2px_0_var(--color-blue)]';
const ABOVE = 'shadow-[inset_0_2px_0_var(--color-blue)]';
/** Rows 40px tall and 100px apart, so their centres are 20, 120 and 220. */
const layOut = () =>
  lines().forEach(
    (li, i) => (li.getBoundingClientRect = () => ({ top: i * 100, height: 40, bottom: i * 100 + 40 }) as DOMRect),
  );
/** Each class is missing: `not.toHaveClass(a, b)` alone passes while only one of them is there. */
const lacks = (li: HTMLElement, ...classes: string[]) => classes.forEach((c) => expect(li).not.toHaveClass(c));
const grab = (n: number) => {
  const h = handle(n);
  h.setPointerCapture = vi.fn();
  fireEvent.pointerDown(h, { pointerId: 7, clientY: 0 });
  return h;
};

afterEach(() => {
  cleanup();
  onChange.mockReset();
  onAdd.mockReset();
});

describe('LineEditor', () => {
  it('names the lines and the button for the part, and no longer says how to mark a number', () => {
    render(scoring());
    expect(screen.queryByText(/Wrap a number/)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Rule 3' })).toHaveValue('Three');
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    cleanup();
    render(<Held kind="setup" start={rowsOf('setup', SETUP)} fresh={null} />);
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Deal {5} tiles.');
    expect(screen.getByRole('button', { name: 'Add step' })).toHaveTextContent('Step');
  });

  it('draws what is in braces in blue behind the text box, which edits plain text', () => {
    render(<Held kind="setup" start={rowsOf('setup', SETUP)} fresh={null} />);
    const blue = lines()[0]!.querySelector('[aria-hidden="true"] span.text-blue');
    expect(blue).toHaveTextContent('{5}');
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveClass('text-transparent');
  });

  it('puts a count picker above each line, every count on for a line for all of them', () => {
    render(scoring());
    const first = screen.getByRole('group', { name: 'Players for Rule 1' });
    expect(within(first).getAllByRole('button', { pressed: true })).toHaveLength(2);
    const third = screen.getByRole('group', { name: 'Players for Rule 3' });
    expect(within(third).getByRole('button', { name: '3 players' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(third).getByRole('button', { name: '2 players' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles a count in a line, and hands the new counts back with the rows', () => {
    render(scoring());
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Players for Rule 1' })).getByRole('button', { name: '2 players' }),
    );
    expect(
      within(screen.getByRole('group', { name: 'Players for Rule 1' })).getByRole('button', { name: '2 players' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(screen.getByRole('group', { name: 'Players for Rule 1' })).getByRole('button', { name: '3 players' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no count picker when the card has one count', () => {
    render(
      <LineEditor
        kind="scoring"
        rows={rowsOf('scoring', SCORING)}
        counts={[2]}
        onChange={onChange}
        onAdd={onAdd}
        fresh={null}
      />,
    );
    expect(screen.queryByRole('group', { name: /Players for/ })).toBeNull();
  });

  it('shows the rulebook page and words under a stored line, and says a line the owner wrote has none', () => {
    render(
      <Held
        kind="scoring"
        start={[{ ...rowsOf('scoring', SCORING)[0]! }, { key: 'r9', text: 'x', counts: null, was: null }]}
        fresh={null}
      />,
    );
    expect(within(lines()[0]!).getByText('p.4')).toBeInTheDocument();
    expect(within(lines()[0]!).getByText('Deal five tiles')).toBeInTheDocument();
    expect(within(lines()[1]!).getByText('No page or quote')).toBeInTheDocument();
  });

  it('puts the pick link at the cursor of the line last typed in', () => {
    render(<Held kind="setup" start={rowsOf('setup', SETUP)} fresh={null} />);
    const box = screen.getByRole('textbox', { name: 'Step 1' }) as HTMLTextAreaElement;
    box.setSelectionRange(5, 5);
    fireEvent.focusOut(box);
    fireEvent.click(screen.getByRole('button', { name: 'Pick link' }));
    expect(box).toHaveValue('Deal {pick}{5} tiles.');
  });

  describe('the pick link, wherever the cursor was', () => {
    const steps = (): Row[] => [
      { key: 'a', text: 'First step.', counts: null, was: null },
      { key: 'b', text: 'Second step.', counts: null, was: null },
      { key: 'c', text: 'Third step.', counts: null, was: null },
    ];
    const heldSteps = () => render(<Held kind="setup" start={steps()} fresh={null} />);
    const box = (n: number) => screen.getByRole('textbox', { name: `Step ${n}` }) as HTMLTextAreaElement;
    const pick = () => fireEvent.click(screen.getByRole('button', { name: 'Pick link' }));
    const values = (n = 3) => Array.from({ length: n }, (_, i) => box(i + 1).value);

    it('ends the last line when nothing was typed in yet', () => {
      heldSteps();
      pick();
      expect(values()).toEqual(['First step.', 'Second step.', 'Third step.{pick}']);
    });

    it('goes into the middle line, at its cursor', () => {
      heldSteps();
      box(2).setSelectionRange(3, 3);
      fireEvent.focusOut(box(2));
      pick();
      expect(values()).toEqual(['First step.', 'Sec{pick}ond step.', 'Third step.']);
    });

    it('goes into the first line, at its cursor', () => {
      heldSteps();
      box(1).setSelectionRange(0, 0);
      fireEvent.focusOut(box(1));
      pick();
      expect(values()).toEqual(['{pick}First step.', 'Second step.', 'Third step.']);
    });

    it('goes into the last line, at its cursor', () => {
      heldSteps();
      box(3).setSelectionRange(5, 5);
      fireEvent.focusOut(box(3));
      pick();
      expect(values()).toEqual(['First step.', 'Second step.', 'Third{pick} step.']);
    });

    it('ends the last line when the line last typed in has been deleted', () => {
      heldSteps();
      box(2).setSelectionRange(3, 3);
      fireEvent.focusOut(box(2));
      fireEvent.click(screen.getByRole('button', { name: 'Delete Step 2' }));
      pick();
      expect(values(2)).toEqual(['First step.', 'Third step.{pick}']);
    });

    it('is not offered when the part has no lines', () => {
      render(<Held kind="setup" start={[]} fresh={null} />);
      expect(screen.queryByRole('button', { name: 'Pick link' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Add step' })).toBeInTheDocument();
    });
  });

  it('draws a whole braced number blue, and the words around it plain', () => {
    render(
      <Held
        kind="scoring"
        start={[{ key: 'r9', text: 'Take {12} tokens, then {3} more.', counts: null, was: null }]}
        fresh={null}
      />,
    );
    const layer = lines()[0]!.querySelector('div[aria-hidden="true"]')!;
    const blue = [...layer.querySelectorAll('span.text-blue')];
    expect(blue.map((b) => b.textContent)).toEqual(['{12}', '{3}']);
    expect(layer).toHaveTextContent('Take {12} tokens, then {3} more.');
    expect(layer.textContent).toBe('Take {12} tokens, then {3} more.');
  });

  it('keeps the blue layer as tall as a text that ends in a new line, and no taller otherwise', () => {
    render(
      <Held
        kind="scoring"
        start={[
          { key: 'r8', text: 'ends\n', counts: null, was: null },
          { key: 'r9', text: '\nstarts', counts: null, was: null },
        ]}
        fresh={null}
      />,
    );
    expect(lines()[0]!.querySelector('div[aria-hidden="true"]')!.textContent).toBe('ends\n\u200b');
    expect(lines()[1]!.querySelector('div[aria-hidden="true"]')!.textContent).toBe('\nstarts');
  });

  it('leaves the text box see-through over the blue layer', () => {
    render(scoring());
    expect(screen.getByRole('textbox', { name: 'Rule 1' }).style.backgroundColor).toBe('transparent');
  });

  it('adds a note line only for a line that has something to say', () => {
    render(
      <Held
        kind="scoring"
        start={[{ key: 'r9', text: 'Mine', counts: null, was: null }, ...rowsOf('scoring', SCORING).slice(2)]}
        fresh={null}
      />,
    );
    const notes = (li: HTMLElement) => [...li.querySelectorAll('span.leading-4')].map((n) => n.textContent);
    expect(notes(lines()[0]!)).toEqual(['No page or quote']);
    expect(notes(lines()[1]!)).toEqual(['You win']);
  });

  it('takes the braces out of a line before comparing it with its rulebook quote', () => {
    const was = {
      id: 'r1',
      text: 'Take 5 tokens',
      counts: null,
      outcome: null,
      sources: [{ book: 1, page: 4, quote: 'Take 5 tokens' }],
    };
    render(<Held kind="scoring" start={[{ key: 'r1', text: 'Take {5} tokens', counts: null, was }]} fresh={null} />);
    expect(within(lines()[0]!).getByText('Direct quote')).toBeInTheDocument();
    expect(within(lines()[0]!).queryByText('Take 5 tokens')).toBeNull();
  });

  it('says "Direct quote" for a second quote that is the line, braces taken out', () => {
    const was = {
      id: 'r1',
      text: 'Take {5} tokens.',
      counts: null,
      outcome: null,
      sources: [
        { book: 1, page: 2, quote: 'Something else entirely.' },
        { book: 1, page: 3, quote: 'Take 5 tokens.' },
      ],
    };
    render(<Held kind="scoring" start={[{ key: 'r1', text: 'Take {5} tokens.', counts: null, was }]} fresh={null} />);
    expect(within(lines()[0]!).getByText('Direct quote')).toBeInTheDocument();
    expect(within(lines()[0]!).getByText('Something else entirely.')).toBeInTheDocument();
  });

  it('offers the pick link for setup steps only', () => {
    render(scoring());
    expect(screen.queryByRole('button', { name: 'Pick link' })).toBeNull();
  });

  it('draws six dots on each handle', () => {
    render(scoring());
    const dots = [...handle(1).querySelectorAll('circle')].map((c) => [c.getAttribute('cx'), c.getAttribute('cy')]);
    expect(dots).toEqual([
      ['5.5', '4'],
      ['10.5', '4'],
      ['5.5', '8'],
      ['10.5', '8'],
      ['5.5', '12'],
      ['10.5', '12'],
    ]);
  });

  it('says what a stored line has that the editor leaves alone, and no more', () => {
    render(<Held kind="setup" start={rowsOf('setup', SETUP)} fresh={null} />);
    expect(screen.getByText('New players only · Says who starts')).toBeInTheDocument();
    cleanup();
    render(<Held kind="setup" start={[{ key: 's9', text: 'Mine', counts: null, was: null }]} fresh={null} />);
    expect(screen.queryByText(/players only|Says who starts/)).toBeNull();
  });

  describe('a text area', () => {
    it('takes its height from a copy of its words, so it follows the text’s size', () => {
      render(scoring());
      const box = screen.getByRole('textbox', { name: 'Rule 1' });
      const copy = () => box.previousElementSibling!;
      expect(copy()).toHaveClass('invisible');
      fireEvent.change(box, { target: { value: 'One, and more\n' } });
      expect(copy().textContent).toBe('One, and more\n\u200b');
      // One grid cell for both, and the box in the flow, where the layout check counts it.
      expect(box).toHaveClass('[grid-area:1/1]', 'size-full');
      expect(copy()).toHaveClass('[grid-area:1/1]');
      expect(box).not.toHaveClass('absolute');
      expect(box.style.height).toBe('');
    });

    it('keeps a line’s height when empty, as its text area does', () => {
      render(scoring());
      const box = screen.getByRole('textbox', { name: 'Rule 1' });
      fireEvent.change(box, { target: { value: '' } });
      expect(box.previousElementSibling!.textContent).toBe('\u200b');
    });

    it('takes the focus when its line is the one just added, and not before', () => {
      const { rerender } = render(scoring());
      expect(screen.getByRole('textbox', { name: 'Rule 2' })).not.toHaveFocus();
      rerender(scoring('r2'));
      expect(screen.getByRole('textbox', { name: 'Rule 2' })).toHaveFocus();
      expect(screen.getByRole('textbox', { name: 'Rule 1' })).not.toHaveFocus();
    });
  });

  describe('the arrow keys on a handle', () => {
    it('move the line down and up, and keep the focus on its handle', () => {
      render(scoring());
      expect(fireEvent.keyDown(handle(1), { key: 'ArrowDown' })).toBe(false);
      expect(onChange).toHaveBeenLastCalledWith(['r2', 'r1', 'r3']);
      expect(screen.getByRole('button', { name: 'Move Rule 2' })).toHaveFocus();
      expect(fireEvent.keyDown(handle(2), { key: 'ArrowUp' })).toBe(false);
      expect(onChange).toHaveBeenLastCalledWith(['r1', 'r2', 'r3']);
      expect(handle(1)).toHaveFocus();
    });

    it('do nothing at either end of the list, nor for any other key', () => {
      render(scoring());
      for (const [n, key] of [
        [1, 'ArrowUp'],
        [3, 'ArrowDown'],
        [2, 'Enter'],
        [2, 'ArrowLeft'],
      ] as const) {
        expect(fireEvent.keyDown(handle(n), { key })).toBe(true);
      }
      expect(onChange).not.toHaveBeenCalled();
    });

    it('stop pulling the focus back once it has moved on', () => {
      render(scoring());
      fireEvent.keyDown(handle(1), { key: 'ArrowDown' });
      expect(screen.getByRole('button', { name: 'Move Rule 2' })).toHaveFocus();
      const words = screen.getByRole('textbox', { name: 'Rule 3' });
      words.focus();
      fireEvent.change(words, { target: { value: 'Three or four' } });
      expect(words).toHaveFocus();
    });
  });

  describe('dragging a handle', () => {
    it('marks where the line will land, above it going up and below it going down', () => {
      render(scoring());
      layOut();
      const h = grab(1);
      expect(h.setPointerCapture).toHaveBeenCalledWith(7);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      const [one, two, three] = lines();
      expect(one).toHaveClass('bg-bg2', 'opacity-70');
      expect(two).toHaveClass(BELOW);
      lacks(two, 'bg-bg2', 'opacity-70', ABOVE);
      lacks(three, 'bg-bg2', 'opacity-70', ABOVE, BELOW);
      lacks(one, ABOVE, BELOW);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 300 });
      expect(three).toHaveClass(BELOW);
      lacks(two, BELOW, ABOVE);
      fireEvent.pointerCancel(h, { pointerId: 7 });
      const g = grab(3);
      fireEvent.pointerMove(g, { pointerId: 7, clientY: 0 });
      expect(one).toHaveClass(ABOVE);
      lacks(one, BELOW, 'opacity-70');
      expect(three).toHaveClass('bg-bg2', 'opacity-70');
      lacks(three, ABOVE, BELOW);
      lacks(two, ABOVE, BELOW);
    });

    it('works out where it lands from the middle of each line', () => {
      render(scoring());
      layOut();
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 100 });
      for (const li of lines()) lacks(li, ABOVE, BELOW);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 121 });
      expect(lines()[1]).toHaveClass(BELOW);
    });

    it('marks no line while it is held where it was', () => {
      render(scoring());
      layOut();
      const h = grab(2);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 120 });
      expect(lines()[1]).toHaveClass('opacity-70');
      for (const li of lines()) lacks(li, ABOVE, BELOW);
    });

    it('drops the line where it was marked, and is let go of', () => {
      render(scoring());
      layOut();
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      fireEvent.pointerUp(h, { pointerId: 7 });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(['r2', 'r1', 'r3']);
      expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('Two');
      for (const li of lines()) lacks(li, 'opacity-70', 'bg-bg2', ABOVE, BELOW);
    });

    it('drops where the last move was even when the drop comes before that move has rendered', () => {
      render(scoring());
      layOut();
      const h = handle(1);
      h.setPointerCapture = vi.fn();
      // One batch: React renders neither press nor move before the next event.
      act(() => {
        fireEvent.pointerDown(h, { pointerId: 7, clientY: 0 });
        fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
        fireEvent.pointerUp(h, { pointerId: 7 });
      });
      expect(onChange).toHaveBeenCalledWith(['r2', 'r1', 'r3']);
      expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('Two');
    });

    it('moves nothing for a tap, and lets go of a cancelled drag', () => {
      render(scoring());
      layOut();
      fireEvent.pointerUp(grab(1), { pointerId: 7 });
      expect(onChange).not.toHaveBeenCalled();
      lacks(lines()[0], 'opacity-70');
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      fireEvent.pointerCancel(h, { pointerId: 7 });
      expect(onChange).not.toHaveBeenCalled();
      for (const li of lines()) lacks(li, 'opacity-70', 'bg-bg2', ABOVE, BELOW);
    });

    it('ignores a pointer that is not dragging this handle', () => {
      render(scoring());
      layOut();
      fireEvent.pointerMove(handle(1), { pointerId: 7, clientY: 130 });
      fireEvent.pointerUp(handle(1), { pointerId: 7 });
      for (const li of lines()) lacks(li, 'opacity-70', 'bg-bg2', ABOVE, BELOW);
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      fireEvent.pointerMove(handle(2), { pointerId: 7, clientY: 0 });
      fireEvent.pointerUp(handle(3), { pointerId: 7 });
      expect(onChange).not.toHaveBeenCalled();
      expect(lines()[0]).toHaveClass('opacity-70');
      expect(lines()[1]).toHaveClass(BELOW);
    });

    it('measures the lines that are left after one is deleted', () => {
      render(scoring());
      fireEvent.click(screen.getByRole('button', { name: 'Delete Rule 3' }));
      onChange.mockReset();
      layOut();
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      fireEvent.pointerUp(h, { pointerId: 7 });
      expect(onChange).toHaveBeenCalledWith(['r2', 'r1']);
    });

    describe('near the edge of the sheet', () => {
      const dragAt = (y: number) => {
        const scrollBy = vi.fn();
        render(
          <div
            data-sheet-scroll
            ref={(el) => {
              if (!el) return;
              el.getBoundingClientRect = () => ({ top: 0, bottom: 500 }) as DOMRect;
              el.scrollBy = scrollBy;
            }}
          >
            {scoring()}
          </div>,
        );
        layOut();
        fireEvent.pointerMove(grab(1), { pointerId: 7, clientY: y });
        cleanup();
        return scrollBy;
      };

      it.each([
        [39, -12],
        [0, -12],
        [461, 12],
        [500, 12],
      ])('scrolls the list under a pointer at %i by %i', (y, by) => {
        const scrollBy = dragAt(y);
        expect(scrollBy).toHaveBeenCalledTimes(1);
        expect(scrollBy).toHaveBeenCalledWith(0, by);
      });

      it.each([40, 41, 250, 459, 460])('leaves the list be under a pointer at %i', (y) => {
        expect(dragAt(y)).not.toHaveBeenCalled();
      });
    });

    it('needs no scrolling sheet around it', () => {
      render(scoring());
      layOut();
      const h = grab(1);
      fireEvent.pointerMove(h, { pointerId: 7, clientY: 130 });
      expect(lines()[1]).toHaveClass(BELOW);
    });
  });
});
