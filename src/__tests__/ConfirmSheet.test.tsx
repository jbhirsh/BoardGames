import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useConfirm } from '../components/ConfirmSheet';

function Host({ run }: { run: () => void }) {
  const { ask, dialog } = useConfirm();
  return (
    <>
      <button
        type="button"
        onClick={() => ask({ title: 'Start a new game?', body: 'Every score is cleared.', yes: 'Start over', run })}
      >
        New game
      </button>
      {dialog}
    </>
  );
}

describe('useConfirm', () => {
  it('shows nothing until asked, then the title, the line and two buttons', () => {
    render(<Host run={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByRole('dialog', { name: 'Start a new game?' })).toBeInTheDocument();
    expect(screen.getByText('Every score is cleared.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeInTheDocument();
  });

  it('runs the action once and closes on the action button', () => {
    const run = vi.fn();
    render(<Host run={run} />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes without running on Cancel, the ✕ and Escape', () => {
    const run = vi.fn();
    render(<Host run={run} />);
    for (const close of [
      () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })),
      () => fireEvent.click(screen.getByRole('button', { name: 'Close Start a new game?' })),
      () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }),
    ]) {
      fireEvent.click(screen.getByRole('button', { name: 'New game' }));
      close();
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(run).not.toHaveBeenCalled();
  });
});
