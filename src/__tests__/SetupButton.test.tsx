import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SetupButton from '../components/SetupButton';
import type { SetupCardState } from '../hooks/useSetupCard';

function state(over: Partial<SetupCardState> = {}): SetupCardState {
  return {
    card: {} as SetupCardState['card'],
    open: false,
    players: 4,
    picking: false,
    hasLevels: false,
    experienced: false,
    setExperienced: vi.fn(),
    lines: [],
    ticked: new Set(),
    done: false,
    toggle: vi.fn(),
    choose: vi.fn(),
    tick: vi.fn(),
    ...over,
  } as SetupCardState;
}

describe('SetupButton', () => {
  it('says Setup, with no count on it, and opens or closes the card', () => {
    const setup = state();
    render(<SetupButton setup={setup} />);
    const label = screen.getByRole('button', { name: 'Setup' });
    expect(label).toHaveAttribute('aria-expanded', 'false');
    expect(label).toHaveAttribute('data-focus-target', 'setup');
    expect(label).toHaveClass('cursor-pointer');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(label);
    expect(setup.toggle).toHaveBeenCalledTimes(1);
  });

  it('points at the card only while it is open', () => {
    const { unmount } = render(<SetupButton setup={state()} />);
    expect(screen.getByRole('button', { name: 'Setup' })).not.toHaveAttribute('aria-controls');
    unmount();
    render(<SetupButton setup={state({ open: true })} />);
    expect(screen.getByRole('button', { name: 'Close setup' })).toHaveAttribute('aria-controls', 'setup-card');
    expect(screen.getByRole('button', { name: 'Close setup' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('is a green Set up once every line is ticked, and a tap starts again', () => {
    const setup = state({ done: true });
    render(<SetupButton setup={setup} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    const done = screen.getByRole('button', { name: 'Set up, done. Untick everything to set up again' });
    expect(done).toHaveTextContent('Set up');
    expect(done).toHaveClass('text-ok-fg', 'border-ok-fg');
    fireEvent.click(done);
    expect(setup.toggle).toHaveBeenCalledTimes(1);
  });
});
