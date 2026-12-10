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

  it('counts the players with a stepper only when the pad allows them', () => {
    const { rerender } = render(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const onAdd = vi.fn();
    const onRemove = vi.fn();
    rerender(
      <PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onAdd={onAdd} onRemove={onRemove} />,
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More players' }));
    expect(onAdd).toHaveBeenCalledOnce();
    // Fewer takes the last player, whoever they are.
    fireEvent.click(screen.getByRole('button', { name: 'Fewer players' }));
    expect(onRemove).toHaveBeenCalledWith(2);
  });

  it('disables the end of the range the table has reached', () => {
    const { rerender } = render(
      <PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onAdd={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Fewer players' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More players' })).toBeEnabled();
    rerender(<PlayerNames names={names} placeholder={placeholder} onRename={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'More players' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fewer players' })).toBeEnabled();
  });
});
