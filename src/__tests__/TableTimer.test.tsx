import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within, cleanup } from '@testing-library/react';
import { useState } from 'react';
import TableTimer from '../components/TableTimer';

// The table timer (components/TableTimer.tsx): the clock is the page's own
// Date, faked, so nothing here waits.

const sounds = vi.hoisted(() => ({ playEnd: vi.fn(), unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', () => sounds);

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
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
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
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
    press(/Team 1's turn/);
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
    // The team playing now reads at full strength on its blue row, the others in the quieter grey.
    expect(within(order).getByText('Playing now')).toHaveClass('text-text');
    expect(within(order).getAllByText('Played')[0]).toHaveClass('text-text2');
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
  describe('the dial', () => {
    const rings = () => Array.from(document.querySelectorAll('svg[viewBox="0 0 340 340"] circle'));
    const circumference = 2 * Math.PI * 150;

    it('sets each digit and colon in its own cell, in the text colour, grey while idle', () => {
      render(<TableTimer seconds={90} storageKey="t" />);
      const dial = screen.getByRole('timer');
      expect(dial.textContent).toBe('1:30');
      expect(Array.from(dial.children).map((c) => [c.textContent, c.className])).toEqual([
        ['1', 'inline-block w-[0.62em] text-center'],
        [':', 'inline-block w-[0.3em] text-center'],
        ['3', 'inline-block w-[0.62em] text-center'],
        ['0', 'inline-block w-[0.62em] text-center'],
      ]);
      expect(dial).toHaveClass('text-text2');
      expect(dial).not.toHaveClass('text-text');
      press('Start');
      expect(screen.getByRole('timer')).toHaveClass('text-text');
      expect(screen.getByRole('timer')).not.toHaveClass('text-text2');
    });

    it('draws the whole ring while idle and the part left once running', () => {
      render(<TableTimer seconds={60} storageKey="t" />);
      const [track, bar] = rings();
      expect(rings()).toHaveLength(2);
      expect(track).toHaveClass('stroke-bg2');
      expect(bar).toHaveClass('stroke-blue');
      expect(bar).toHaveAttribute('stroke-dasharray', `${circumference} ${circumference}`);
      press('Start');
      advance(15_000);
      const [, running] = rings();
      const [dash, gap] = running.getAttribute('stroke-dasharray')!.split(' ').map(Number);
      expect(dash).toBeCloseTo(circumference * 0.75, 6);
      expect(gap).toBeCloseTo(circumference, 6);
    });

    it('is white on the red screen, with a bare track and no bar for the time that has gone', () => {
      render(<TableTimer seconds={5} storageKey="t" />);
      press('Start');
      advance(5_100);
      const dialog = screen.getByRole('alertdialog');
      const dial = within(dialog).getByRole('timer');
      expect(dial).toHaveClass('text-on-fill');
      expect(dial).not.toHaveClass('text-text2');
      expect(dial).not.toHaveClass('text-text');
      expect(dial.textContent).toBe('0:00');
      const circles = Array.from(dialog.querySelectorAll('svg circle'));
      expect(circles).toHaveLength(1);
      expect(circles[0]).toHaveClass('stroke-on-fill/30');
      expect(circles[0]).not.toHaveClass('stroke-bg2');
    });
  });

  describe('the teams', () => {
    it('fills the team chip in the colour the pickers give that team, the sixth team included', () => {
      const chip = () => screen.getByRole('button', { name: /turn\. Show the turn order/ });
      const { rerender } = render(<TableTimer seconds={60} storageKey="t" team={1} teams={6} />);
      expect(chip()).toHaveClass('bg-team-1', 'text-team-1-ink');
      rerender(<TableTimer seconds={60} storageKey="t" team={2} teams={6} />);
      expect(chip()).toHaveClass('bg-team-2', 'text-black');
      rerender(<TableTimer seconds={60} storageKey="t" team={6} teams={6} />);
      expect(chip()).toHaveClass('bg-team-6', 'text-black');
    });

    it('needs both the team and the count to show teams', () => {
      const { rerender } = render(<TableTimer seconds={60} storageKey="t" team={2} />);
      expect(screen.queryByRole('button', { name: 'Next team' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /turn order/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /teams\./ })).not.toBeInTheDocument();
      rerender(<TableTimer seconds={60} storageKey="t" teams={3} />);
      expect(screen.queryByRole('button', { name: 'Next team' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /turn order/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /teams\./ })).not.toBeInTheDocument();
    });

    it('keeps Start inside the dial panel, with a labelled Reset beside it once the clock has started', () => {
      render(<TableTimer seconds={60} storageKey="t" team={1} teams={3} />);
      const row = screen.getByRole('button', { name: 'Start' }).parentElement!;
      expect(row.children).toHaveLength(1);
      expect(row.parentElement).toContainElement(screen.getByRole('timer'));
      press('Start');
      expect(row.children).toHaveLength(2);
      expect(row.children[1]).toBe(screen.getByRole('button', { name: 'Reset' }));
      expect(screen.getByRole('button', { name: 'Pause' })).toBe(row.children[0]);
    });

    it('names the teams when the game gives them, in the turn button, the order and the time’s-up screen', () => {
      render(<TableTimer seconds={5} storageKey="t" team={2} teams={2} teamNames={['Team Glad', 'Team Mad']} />);
      fireEvent.click(screen.getByRole('button', { name: /Team Mad's turn/ }));
      expect(within(screen.getByRole('dialog', { name: 'Turn order' })).getByText('Team Glad')).toBeInTheDocument();
      cleanup();
      render(<TableTimer seconds={5} storageKey="t" team={2} teams={2} teamNames={['Team Glad', 'Team Mad']} />);
      press('Start');
      advance(5_100);
      expect(screen.getByText('Team Mad is done')).toBeInTheDocument();
    });

    it('does nothing more than reset when no one listens for the next team', () => {
      const errors = vi.fn();
      window.addEventListener('error', errors);
      render(<TableTimer seconds={60} storageKey="t" team={1} teams={3} />);
      press('Start');
      advance(10_000);
      press(/Team 1's turn/);
      press('Next team');
      expect(errors).not.toHaveBeenCalled();
      window.removeEventListener('error', errors);
      expect(screen.getByRole('timer')).toHaveAccessibleName('1:00');
    });

    it("names the team on the time's-up screen only when there are teams", () => {
      const first = render(<Teams />);
      press('Start');
      advance(60_100);
      const dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByText('Team 1 is done')).toBeInTheDocument();
      expect(within(dialog).getByText('Team 1 is done').querySelector('span')).toHaveClass('bg-team-1');
      expect(within(dialog).getByRole('button', { name: 'Next team' }).parentElement).toHaveClass('grid-cols-2');
      first.unmount();
      localStorage.clear();
      render(<TableTimer seconds={5} storageKey="t" />);
      press('Start');
      advance(5_100);
      const bare = screen.getByRole('alertdialog');
      expect(within(bare).queryByText(/is done/)).not.toBeInTheDocument();
      expect(within(bare).queryByRole('button', { name: 'Next team' })).not.toBeInTheDocument();
      expect(within(bare).getByRole('button', { name: 'Reset' }).parentElement).toHaveClass('grid-cols-1');
      expect(within(bare).getByRole('button', { name: 'Reset' }).parentElement).not.toHaveClass('grid-cols-2');
    });

    it('lists the turn order in each team’s colour, the one playing now picked out', () => {
      render(<TableTimer seconds={60} storageKey="t" team={2} teams={3} />);
      press(/Team 2's turn/);
      const order = screen.getByRole('dialog', { name: 'Turn order' });
      const rows = within(order)
        .getAllByText(/^Team \d$/)
        .map((b) => b.closest('div')!);
      expect(rows.map((r) => r.textContent)).toEqual(['Team 1Played', 'Team 2Playing now', 'Team 3Up next']);
      expect(rows.map((r) => r.querySelector('span span')!.className)).toEqual([
        'size-2 rounded-full bg-team-1',
        'size-2 rounded-full bg-team-2',
        'size-2 rounded-full bg-team-3',
      ]);
      expect(rows[1]).toHaveClass('border-blue', 'bg-blue/12');
      expect(rows[1]).not.toHaveClass('border-border');
      for (const quiet of [rows[0], rows[2]]) {
        expect(quiet).toHaveClass('border-border', 'bg-bg2');
        expect(quiet).not.toHaveClass('border-blue');
      }
    });

    it('closes the turn order with Done, with Escape, and shows no sheet until asked', () => {
      render(<TableTimer seconds={60} storageKey="t" team={1} teams={3} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      press(/Team 1's turn/);
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      press('Done');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      press(/Team 1's turn/);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('the settings', () => {
    it('opens from the length chip and from the teams chip, and only shows its own sheet', () => {
      render(<Teams />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      press('3 teams. Change settings');
      expect(
        screen
          .getAllByRole('dialog')
          .map(
            (d) =>
              d.getAttribute('aria-labelledby') &&
              document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent,
          ),
      ).toEqual(['Timer settings']);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      press(/Turn length 1:00/);
      expect(
        screen
          .getAllByRole('dialog')
          .map(
            (d) =>
              d.getAttribute('aria-labelledby') &&
              document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent,
          ),
      ).toEqual(['Timer settings']);
    });

    it('steps the length down by 5 seconds and up by 5, within 0:05 and 10:00', () => {
      render(<TableTimer seconds={60} storageKey="t" />);
      press(/Turn length 1:00/);
      fireEvent.click(screen.getByRole('button', { name: 'Fewer turn length' }));
      expect(screen.getByRole('dialog')).toHaveTextContent('0:55');
      fireEvent.click(screen.getByRole('button', { name: 'More turn length' }));
      fireEvent.click(screen.getByRole('button', { name: 'More turn length' }));
      expect(screen.getByRole('dialog')).toHaveTextContent('1:05');
      expect(screen.getByRole('timer')).toHaveAccessibleName('1:05');
    });

    it('enables Fewer one step above 0:05 and More one step below 10:00', () => {
      const low = render(<TableTimer seconds={10} storageKey="t" />);
      press(/Turn length 0:10/);
      expect(screen.getByRole('button', { name: 'Fewer turn length' })).toBeEnabled();
      low.unmount();
      localStorage.clear();
      const high = render(<TableTimer seconds={595} storageKey="t" />);
      press(/Turn length 9:55/);
      expect(screen.getByRole('button', { name: 'More turn length' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'More turn length' }));
      expect(screen.getByRole('button', { name: 'More turn length' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Fewer turn length' })).toBeEnabled();
      high.unmount();
    });

    it('stops More at 10:00 and Fewer at 0:05', () => {
      render(<TableTimer seconds={600} storageKey="t" />);
      press(/Turn length 10:00/);
      expect(screen.getByRole('button', { name: 'More turn length' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Fewer turn length' })).toBeEnabled();
    });

    it('says nothing about resetting while the timer is fresh', () => {
      render(<TableTimer seconds={60} storageKey="t" />);
      press(/Turn length/);
      expect(screen.queryByText('Reset to change it')).not.toBeInTheDocument();
      expect(screen.queryByText('Teams')).not.toBeInTheDocument();
    });

    it('changes the number of teams a step at a time, within 2 and 6', () => {
      const onTeams = vi.fn();
      const mid = render(<TableTimer seconds={60} storageKey="t" team={1} teams={3} onTeams={onTeams} />);
      press('3 teams. Change settings');
      const sheet = screen.getByRole('dialog', { name: 'Timer settings' });
      expect(within(sheet).getByText('Teams')).toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole('button', { name: 'Fewer teams' }));
      fireEvent.click(within(sheet).getByRole('button', { name: 'More teams' }));
      expect(onTeams.mock.calls).toEqual([[2], [4]]);
      mid.unmount();
      onTeams.mockClear();

      const low = render(<TableTimer seconds={60} storageKey="t" team={1} teams={2} onTeams={onTeams} />);
      press('2 teams. Change settings');
      expect(screen.getByRole('button', { name: 'Fewer teams' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'More teams' })).toBeEnabled();
      low.unmount();

      const top = render(<TableTimer seconds={60} storageKey="t" team={1} teams={6} onTeams={onTeams} />);
      press('6 teams. Change settings');
      expect(screen.getByRole('button', { name: 'More teams' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Fewer teams' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Fewer teams' }));
      expect(onTeams).toHaveBeenCalledWith(5);
      top.unmount();

      render(<TableTimer seconds={60} storageKey="t" team={1} teams={5} onTeams={onTeams} />);
      press('5 teams. Change settings');
      expect(screen.getByRole('button', { name: 'More teams' })).toBeEnabled();
    });

    it('has a Teams row only with both the teams and a way to change them', () => {
      const first = render(<TableTimer seconds={60} storageKey="t" team={1} teams={3} />);
      press('3 teams. Change settings');
      expect(screen.queryByText('Teams')).not.toBeInTheDocument();
      first.unmount();
      render(<TableTimer seconds={60} storageKey="t" onTeams={vi.fn()} />);
      press(/Turn length/);
      expect(screen.queryByText('Teams')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'More teams' })).not.toBeInTheDocument();
    });
  });
});
