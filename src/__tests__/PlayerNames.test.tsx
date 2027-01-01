import { stubMatchMedia } from './helpers/stubMatchMedia';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PlayerNames from '../components/PlayerNames';

const names = ['Ana', '', 'Cy'];
const placeholder = (i: number) => `Player ${i + 1}`;

describe('PlayerNames', () => {
  it('draws a named box for each player, an empty one standing for its seat', () => {
    render(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} />);
    const boxes = screen.getAllByRole('textbox');
    expect(boxes.map((b) => (b as HTMLInputElement).value)).toEqual(['Ana', '', 'Cy']);
    expect(boxes.map((b) => b.getAttribute('placeholder'))).toEqual(['Player 1', 'Player 2', 'Player 3']);
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual(['Player 1 name', 'Player 2 name', 'Player 3 name']);
    expect(boxes[0]).toHaveAttribute('maxlength', '24');
  });

  it('calls a box by its label when one is given, not by its placeholder', () => {
    render(
      <PlayerNames
        names={['Us']}
        placeholder={(i) => `Team ${i + 1}`}
        label={(i) => `Partnership ${i + 1}`}
        onRename={vi.fn()}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Partnership 1 name' })).toHaveAttribute('placeholder', 'Team 1');
  });

  it('says which box was typed in, and what was typed', () => {
    const onRename = vi.fn();
    render(<PlayerNames names={names} placeholder={placeholder} onRename={onRename} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Ben' } });
    expect(onRename).toHaveBeenCalledOnce();
    expect(onRename).toHaveBeenCalledWith(1, 'Ben');
  });

  it('adds and removes a player only when the pad allows it', () => {
    const { rerender } = render(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const onAdd = vi.fn();
    const onRemove = vi.fn();
    rerender(
      <PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onAdd={onAdd} onRemove={onRemove} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(onAdd).toHaveBeenCalledOnce();
    // Each name has a − that takes that player away.
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Player 2' }));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('hides the end of the range the table has reached', () => {
    const { rerender } = render(
      <PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onAdd={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add player' })).toBeEnabled();
    rerender(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Player 3' })).toBeEnabled();
  });
});

describe('PlayerNames: the − button', () => {
  it('is a pointer with a 44px tap area at every width, not only a phone’s', () => {
    render(<PlayerNames names={['A', 'B', 'C']} placeholder={placeholder} onRename={vi.fn()} onRemove={vi.fn()} />);
    const remove = screen.getByRole('button', { name: 'Remove Player 1' });
    expect(remove).toHaveClass('cursor-pointer', 'after:absolute');
    expect(remove.className).not.toContain('max-sm:after');
  });

  it('leaves room for the − on every box, and only while it is drawn', () => {
    const { rerender } = render(
      <PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onRemove={vi.fn()} />,
    );
    const [first, second, third] = screen.getAllByRole('textbox');
    for (const box of [first, second, third]) expect(box).toHaveClass('pr-10');
    rerender(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} />);
    for (const box of screen.getAllByRole('textbox')) expect(box).not.toHaveClass('pr-10');
  });
});

describe('PlayerNames, laid out', () => {
  const seat = (i: number) => `Player ${i + 1}`;

  it('sets the boxes two to a row, as every pad asks', () => {
    const { container } = render(<PlayerNames names={['', '']} placeholder={seat} onRename={vi.fn()} />);
    expect(container.firstElementChild).toHaveClass('grid-cols-[repeat(auto-fill,minmax(max(7em,40%),1fr))]');
  });

  it('gives a name too long for half a row the whole row, and takes it back', () => {
    // jsdom lays nothing out: a row of 362px, and 10px a letter.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(362);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent.length * 10;
    });
    stubMatchMedia(false);
    const long = 'Bartholomew Featherstonehaugh';
    const { rerender } = render(<PlayerNames names={['Sam', long]} placeholder={seat} onRename={vi.fn()} />);
    const cell = (i: number) => screen.getAllByRole('textbox')[i].parentElement;
    expect(cell(1)).toHaveClass('col-span-full');
    expect(cell(0)).not.toHaveClass('col-span-full');
    rerender(<PlayerNames names={['Sam', 'Bo']} placeholder={seat} onRename={vi.fn()} />);
    expect(cell(1)).not.toHaveClass('col-span-full');
    vi.restoreAllMocks();
  });
});

describe('a name box’s ×', () => {
  const box = (seat: number) => screen.getByRole('textbox', { name: `Player ${seat} name` });

  it('is on the box being typed in alone, clears it and keeps it focused', () => {
    const onRename = vi.fn();
    render(<PlayerNames names={names} placeholder={placeholder} onRename={onRename} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    fireEvent.focus(box(2));
    // Nothing to clear in an empty one.
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    fireEvent.focus(box(1));
    expect(box(1)).toHaveClass('max-sm:pr-10');
    expect(box(3)).not.toHaveClass('max-sm:pr-10');
    fireEvent.click(screen.getByRole('button', { name: 'Clear text' }));
    expect(onRename).toHaveBeenCalledExactlyOnceWith(0, '');
    expect(box(1)).toHaveFocus();
  });

  it('makes room beside a box’s −', () => {
    render(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onRemove={vi.fn()} />);
    expect(box(1)).toHaveClass('pr-10');
    expect(box(1)).not.toHaveClass('max-sm:pr-18');
    fireEvent.focus(box(1));
    expect(box(1)).toHaveClass('max-sm:pr-18');
    expect(screen.getByRole('button', { name: 'Clear text' })).toHaveClass('right-9.5');
  });
});
