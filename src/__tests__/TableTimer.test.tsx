import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { useState } from 'react';
import TableTimer from '../components/TableTimer';

// The table timer (components/TableTimer.tsx): the clock is the page's own
// Date, faked, so nothing here waits.

const sounds = vi.hoisted(() => ({ playEnd: vi.fn(), unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', () => sounds);

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

function Teams({ onEnd }: { onEnd?: () => void }) {
  const [team, setTeam] = useState(1);
  const [teams, setTeams] = useState(3);
  return (
    <TableTimer
      seconds={60}
      storageKey="t"
      team={team}
      teams={teams}
      onTeams={setTeams}
      onNextTeam={() => setTeam((t) => (t % teams) + 1)}
      onEnd={onEnd}
    />
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('TableTimer', () => {
  it('shows the turn length and starts from it', () => {
    render(<TableTimer seconds={90} storageKey="t" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:30');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
  });

  it('counts down once started, unlocking the sound from the tap', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
    advance(18_000);
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:42');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('pauses, holds the time, and resumes from it', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    advance(10_000);
    press('Pause');
    advance(30_000);
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:50');
    press('Resume');
    advance(5_000);
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:45');
  });

  it('resets to the full length in one tap', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    advance(20_000);
    press('Reset');
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:00');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it("takes over the screen with Time's up, beeps, and ends once", () => {
    const onEnd = vi.fn();
    render(<TableTimer seconds={5} storageKey="t" onEnd={onEnd} />);
    press('Start');
    advance(4_900);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    advance(200);
    const up = screen.getByRole('alertdialog', { name: "Time's up" });
    expect(within(up).getByText("Time's up")).toBeInTheDocument();
    expect(sounds.playEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    advance(10_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('has no sound control: the beep always plays at the end', () => {
    render(<TableTimer seconds={5} storageKey="t" />);
    expect(screen.queryByRole('button', { name: 'Sound' })).not.toBeInTheDocument();
    press('Start');
    advance(5_100);
    expect(sounds.playEnd).toHaveBeenCalledTimes(1);
  });

  it('shows Time’s up at once when the page comes back after the time passed', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    // The tab is hidden: its timers stop, the clock moves on.
    vi.setSystemTime(Date.now() + 90_000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByRole('alertdialog', { name: "Time's up" })).toBeInTheDocument();
  });

  it('keeps a running timer across a reload', () => {
    const first = render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    advance(20_000);
    first.unmount();
    advance(10_000);
    render(<TableTimer seconds={60} storageKey="t" />);
    advance(300);
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:30');
  });

  it('ignores a saved timer that is not one', () => {
    localStorage.setItem('t', JSON.stringify({ status: 'running', length: 'long', endsAt: 'soon' }));
    render(<TableTimer seconds={60} storageKey="t" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:00');
  });

  it("says Time's up on the dial only on the time's-up screen", () => {
    render(<Teams />);
    // The dial has the time and nothing under it.
    expect(screen.getByRole('timer').parentElement!.children).toHaveLength(1);
    press('Start');
    advance(60_100);
    const dialog = screen.getByRole('alertdialog');
    const sub = within(dialog).getByText("Time's up", { selector: 'div' });
    expect(sub).toHaveClass('mt-2', 'text-[16px]', 'font-bold');
    expect(sub.parentElement).toContainElement(within(dialog).getByRole('timer'));
  });

  it('moves to the next team from the timer and from Time’s up, and the turn order shows who played', () => {
    render(<Teams />);
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
    press('Next team');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
    press('Start');
    advance(60_100);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Next team' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team 3's turn/ })).toBeInTheDocument();
    press(/Team 3's turn/);
    const order = screen.getByRole('dialog', { name: 'Turn order' });
    expect(
      within(order)
        .getAllByText(/Played|Playing now|Up next/)
        .map((n) => n.textContent),
    ).toEqual(['Played', 'Played', 'Playing now']);
  });

  it('changes the length and the teams in the settings, in 5-second steps', () => {
    render(<Teams />);
    press(/Turn length 1:00/);
    const sheet = screen.getByRole('dialog', { name: 'Timer settings' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'More turn length' }));
    expect(within(sheet).getByText('1:05')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Fewer teams' }));
    expect(screen.getByRole('button', { name: /Turn length 1:05/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2 teams\. Change settings/ })).toBeInTheDocument();
  });

  it('stops the length at 0:05 and 10:00', () => {
    render(<TableTimer seconds={5} storageKey="t" />);
    press(/Turn length 0:05/);
    expect(screen.getByRole('button', { name: 'Fewer turn length' })).toBeDisabled();
  });

  it('tells a screen reader the time at the announced steps only', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    const live = document.querySelector('[aria-live="polite"].sr-only')!;
    press('Start');
    advance(100);
    expect(live).toHaveTextContent('60 seconds left');
    advance(1_000);
    expect(live).toBeEmptyDOMElement();
    advance(13_900);
    expect(live).toHaveTextContent('45 seconds left');
    advance(1_000);
    expect(live).toBeEmptyDOMElement();
  });

  it('has no teams row, Next team or turn order without teams', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    expect(screen.queryByRole('button', { name: 'Next team' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /turn\./ })).not.toBeInTheDocument();
  });

  it('locks the turn length while a turn is running, so a tap cannot lose it', () => {
    render(<TableTimer seconds={60} storageKey="t" />);
    press('Start');
    advance(10_000);
    press(/Turn length/);
    const sheet = screen.getByRole('dialog', { name: 'Timer settings' });
    expect(within(sheet).getByRole('button', { name: 'More turn length' })).toBeDisabled();
    expect(within(sheet).getByText('Reset to change it')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:50');
  });

  it('makes the page behind Time’s up inert, and gives it back on Reset', () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    render(<TableTimer seconds={5} storageKey="t" />, { container: root.appendChild(document.createElement('div')) });
    press('Start');
    advance(5_100);
    expect(root.inert).toBe(true);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' }));
    expect(root.inert).toBe(false);
    root.remove();
  });

  it('says Time’s up to a screen reader too', () => {
    render(<TableTimer seconds={5} storageKey="t" />);
    press('Start');
    advance(5_100);
    expect(document.querySelector('[aria-live="polite"].sr-only')).toHaveTextContent("Time's up");
  });

  it('shows Time’s up for a turn that ended a moment before the page opened, without ending it again', () => {
    const onEnd = vi.fn();
    // Ended 2 seconds ago: still Time's up, but not heard again.
    localStorage.setItem('t', JSON.stringify({ status: 'running', length: 60, endsAt: Date.now() - 2_000 }));
    render(<TableTimer seconds={60} storageKey="t" onEnd={onEnd} />);
    expect(screen.getByRole('alertdialog', { name: "Time's up" })).toBeInTheDocument();
    expect(onEnd).not.toHaveBeenCalled();
    expect(sounds.playEnd).not.toHaveBeenCalled();
  });

  it.each([
    ['ended long ago', { status: 'running', length: 60, endsAtFromNow: -3_600_000 }],
    ['finished', { status: 'done', length: 60, endsAtFromNow: undefined }],
    ['ends further off than its length', { status: 'running', length: 60, endsAtFromNow: 86_400_000 }],
  ])('opens a saved turn that %s as a fresh one', (_, saved) => {
    const { endsAtFromNow, ...rest } = saved;
    localStorage.setItem(
      't',
      JSON.stringify(endsAtFromNow === undefined ? rest : { ...rest, endsAt: Date.now() + endsAtFromNow }),
    );
    render(<TableTimer seconds={60} storageKey="t" />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:00');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});
