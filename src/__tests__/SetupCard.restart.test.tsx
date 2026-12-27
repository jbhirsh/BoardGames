import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SetupCard from '../components/SetupCard';
import type { SetupCard as Card } from '../data/setupTypes';
import { useSetupCard } from '../hooks/useSetupCard';
import { SHELF } from './helpers/collection';

// A finished setup checklist starts again for the next game night.

const card: Card = {
  counts: [2, 3],
  tags: {},
  lines: (n) => [
    { id: 'deal', text: [`Deal ${n} hands`], page: 1, quote: 'deal' },
    { id: 'start', text: ['Pick who starts'], page: 1, quote: 'start' },
  ],
};
const game = SHELF[0]!;

function Page() {
  const setup = useSetupCard('azul', 2, card)!;
  return <SetupCard game={game} setup={setup} readerFailed={false} onOpen={vi.fn()} />;
}
const show = () =>
  render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
const steps = () => screen.getAllByRole('checkbox');
const finish = () => steps().forEach((box) => fireEvent.click(box));

beforeEach(() => localStorage.clear());

describe('a finished setup checklist', () => {
  it('starts again with one tap, and focus goes to its first step', () => {
    show();
    finish();
    fireEvent.click(screen.getByRole('button', { name: 'Set up again' }));
    expect(steps().map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'false']);
    expect(screen.queryByRole('group', { name: 'Setup done' })).not.toBeInTheDocument();
    expect(steps()[0]).toHaveFocus();
    expect(localStorage.getItem('gameroom:setup:azul')).toBe('[]');
  });

  it('folds again when finished a second time', () => {
    show();
    finish();
    fireEvent.click(screen.getByRole('button', { name: 'Set up again' }));
    finish();
    expect(screen.getByRole('group', { name: 'Setup done' })).toBeInTheDocument();
  });

  it('clears the steps of every count', () => {
    localStorage.setItem('gameroom:setup:azul', JSON.stringify(['deal', 'start', 'other']));
    const view = renderHook(() => useSetupCard('azul', 3, card)!);
    act(() => view.result.current.restart());
    expect([...view.result.current.ticked]).toEqual([]);
    expect(localStorage.getItem('gameroom:setup:azul')).toBe('[]');
  });
});
