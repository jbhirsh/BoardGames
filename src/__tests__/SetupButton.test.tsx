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
    pick: vi.fn(),
    choose: vi.fn(),
    tick: vi.fn(),
    ...over,
  } as SetupCardState;
}

describe('SetupButton', () => {
  it('says Setup and the count beside it, and opens the card or changes the count', () => {
    const setup = state();
    render(<SetupButton setup={setup} />);
    const label = screen.getByRole('button', { name: 'Setup' });
    expect(label).toHaveAttribute('aria-expanded', 'false');
    expect(label).toHaveAttribute('data-focus-target', 'setup');
    fireEvent.click(label);
    expect(setup.toggle).toHaveBeenCalledTimes(1);
    const count = screen.getByRole('button', { name: 'Players: 4. Change' });
    expect(count).toHaveTextContent('4');
    expect(count).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(count);
    expect(setup.pick).toHaveBeenCalledTimes(1);
  });

  it('points both buttons at the card only while it is open', () => {
    const { unmount } = render(<SetupButton setup={state()} />);
    expect(screen.getByRole('button', { name: 'Setup' })).not.toHaveAttribute('aria-controls');
    expect(screen.getByRole('button', { name: /^Players/ })).not.toHaveAttribute('aria-controls');
    unmount();
    render(<SetupButton setup={state({ open: true, picking: true })} />);
    expect(screen.getByRole('button', { name: 'Setup' })).toHaveAttribute('aria-controls', 'setup-card');
    expect(screen.getByRole('button', { name: /^Players/ })).toHaveAttribute('aria-controls', 'setup-card');
    expect(screen.getByRole('button', { name: 'Setup' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Players/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('has the label alone while no count is known', () => {
    render(<SetupButton setup={state({ players: null })} />);
    expect(screen.getByRole('button', { name: 'Setup' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Players/ })).toBeNull();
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
