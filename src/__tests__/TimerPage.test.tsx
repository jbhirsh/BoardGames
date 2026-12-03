import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import TimerPage from '../components/TimerPage';
import FirstPlayerPage from '../components/FirstPlayerPage';

// /timer/:slug and /first/:slug? (components/TimerPage.tsx, FirstPlayerPage.tsx).

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/timer/:slug" element={<TimerPage />} />
        <Route path="/first/:slug?" element={<FirstPlayerPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());

describe('TimerPage', () => {
  it('shows the not-found page for a game whose rulebook gives no turn length', () => {
    renderPage('/timer/catan');
    expect(screen.getByRole('heading', { level: 1, name: 'No timer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('saves nothing for a slug that has no timer', () => {
    renderPage('/timer/not-a-game');
    expect(localStorage.length).toBe(0);
  });

  it("opens a game's timer at its rulebook's length, under the Table Timer heading", () => {
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:30');
  });

  it('goes round the teams with Next team and keeps the turn for next time', () => {
    const first = renderPage('/timer/poetry-for-neanderthals');
    fireEvent.click(screen.getByRole('button', { name: 'Next team' }));
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next team' }));
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next team' }));
    first.unmount();
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it('fixes a saved turn that no longer fits the number of teams', () => {
    localStorage.setItem('timer:poetry-for-neanderthals:teams', '2');
    localStorage.setItem('timer:poetry-for-neanderthals:team', '9');
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it('is the timer alone: Who goes first is its own page', () => {
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('FirstPlayerPage', () => {
  it('opens the picker on its own, with no game’s rule', () => {
    renderPage('/first');
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
    expect(screen.queryByText(/The rulebook says/)).not.toBeInTheDocument();
  });

  it("opens a game's page with its rulebook's rule, under its name", () => {
    renderPage('/first/poetry-for-neanderthals');
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
    expect(screen.getByText('poetry-for-neanderthals')).toBeInTheDocument();
    expect(screen.getByText(/Team Glad goes first/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
  });

  it('shows no rule for a game whose rulebook gives none', () => {
    renderPage('/first/catan');
    expect(screen.queryByText(/The rulebook says/)).not.toBeInTheDocument();
  });
});
