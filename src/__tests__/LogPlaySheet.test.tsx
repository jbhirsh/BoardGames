import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router';
import LogPlaySheet from '../components/LogPlaySheet';
import { PlayLogContext } from '../context/playLogValue';
import { rememberedNames } from '../client/playerNames';
import type { ShownPlay } from '../utils/playLog';
import { localDay } from '../utils/playQueue';
import { fakeLog } from './helpers/padLog';

// Logging and editing a play by hand (#627): what Save and Delete queue
// and ask.

const GAME = { gameId: 'azul', part: '', name: 'Azul', img: '/art/azul.webp' };
const PLAY: ShownPlay = {
  id: '11111111-1111-4111-8111-111111111111',
  gameId: 'azul',
  part: '',
  playedOn: '2026-12-14',
  createdAt: 1,
  players: [
    { name: 'Jess', score: 97, won: false },
    { name: 'Maya', score: 99, won: true },
    { name: 'Sam', score: 65, won: false },
  ],
};

const P2 = (name: string, won: boolean) => ({ name, score: 1, won });

let log = fakeLog();
const onClose = vi.fn();
beforeEach(() => {
  localStorage.clear();
  log = fakeLog();
  onClose.mockReset();
});
afterEach(() => vi.restoreAllMocks());

function renderSheet(play?: ShownPlay, game = GAME) {
  return render(
    <MemoryRouter>
      <PlayLogContext.Provider value={log}>
        <LogPlaySheet game={game} play={play} onClose={onClose} />
      </PlayLogContext.Provider>
    </MemoryRouter>,
  );
}

const sheet = (name: string) => screen.getByRole('dialog', { name });
const row = (label: string) => screen.getByRole('button', { name: (name) => name.startsWith(label) });
/** Done on the sheet over the play's, which then closes. */
function done() {
  const over = screen.getAllByRole('dialog').at(-1)!;
  fireEvent.click(within(over).getByRole('button', { name: 'Done' }));
  expect(over).not.toBeInTheDocument();
}

function name(players: string[]) {
  fireEvent.click(row('Who played'));
  const boxes = () => within(sheet('Who played')).getAllByRole('textbox');
  players.forEach((n, i) => {
    if (i >= boxes().length) fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    fireEvent.change(boxes()[i], { target: { value: n } });
  });
  done();
}

function crown(...winners: string[]) {
  fireEvent.click(row('Who played'));
  for (const w of winners) fireEvent.click(within(sheet('Who played')).getByRole('checkbox', { name: w }));
  done();
}

describe('a new play', () => {
  it('links to the game’s plays on the log page, closing the sheet', () => {
    renderSheet();
    const link = screen.getByRole('link', { name: 'View this game’s plays' });
    expect(link).toHaveAttribute('href', '/plays?game=azul');
    fireEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it('asks for the players, then a winner, before it saves', () => {
    renderSheet();
    expect(sheet('Log a play of Azul')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Add who played to save the play');
    expect(row('Who played')).toHaveTextContent('None yet');
    name(['Jess', 'Sam']);
    expect(save).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Pick who won to save the play');
    crown('Sam');
    expect(save).toBeEnabled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('saves today’s play to the queue with its players, winners first in the rows, and remembers their names', () => {
    renderSheet();
    name(['  Jess ', '', 'Sam', 'Leo']);
    crown('Sam', 'Leo');
    expect(row('Who played')).toHaveTextContent(/^Who playedSam,Leo,Jess$/);
    expect(row('Who played').querySelectorAll('svg.text-crown')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Scores/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.log).toHaveBeenCalledTimes(1);
    const [play] = log.log.mock.calls[0];
    expect(play.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(play).toEqual({
      id: play.id,
      gameId: 'azul',
      part: '',
      playedOn: localDay(new Date()),
      players: [
        { name: 'Jess', score: null, won: false },
        { name: 'Sam', score: null, won: true },
        { name: 'Leo', score: null, won: true },
      ],
    });
    expect(log.edit).not.toHaveBeenCalled();
    expect(rememberedNames()).toEqual(['Jess', 'Sam', 'Leo']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('logs the game inside a box as its part', () => {
    renderSheet(undefined, { gameId: 'card-deck', part: 'hearts', name: 'Hearts', img: undefined } as never);
    name(['Jess']);
    crown('Jess');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.log.mock.calls[0][0]).toMatchObject({ gameId: 'card-deck', part: 'hearts' });
    expect(document.querySelector('img')).toBeNull();
  });

  it('takes another day from the date picker, up to today, and keeps its day when the picker is cleared', () => {
    renderSheet();
    const date = screen.getByLabelText(/^Date/);
    expect(date).toHaveAttribute('max', localDay(new Date()));
    expect(date).toBeRequired();
    expect(date.closest('label')).toHaveTextContent('Today');
    fireEvent.change(date, { target: { value: '2026-03-05' } });
    expect(date.closest('label')).toHaveTextContent(/Mar 5/);
    fireEvent.change(date, { target: { value: '' } });
    expect(date.closest('label')).toHaveTextContent(/Mar 5/);
    name(['Jess']);
    crown('Jess');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.log.mock.calls[0][0].playedOn).toBe('2026-03-05');
  });

  it('shows the game’s art and name', () => {
    renderSheet();
    expect(sheet('Log a play of Azul').querySelector('img')).toHaveAttribute('src', '/art/azul.webp');
    expect(within(sheet('Log a play of Azul')).getByText('Azul')).toBeInTheDocument();
  });

  it('centers a small piece of art beside the name', () => {
    renderSheet();
    const row = within(sheet('Log a play of Azul')).getByText('Azul').parentElement!;
    expect(row).toHaveClass('justify-center');
    expect(row.querySelector('img')!.parentElement).toHaveClass('size-16');
  });

  it('opens the phone’s own date picker on a tap', () => {
    renderSheet();
    const date = screen.getByLabelText<HTMLInputElement>(/^Date/);
    const showPicker = vi.fn();
    Object.defineProperty(date, 'showPicker', { value: showPicker });
    fireEvent.click(date);
    expect(showPicker).toHaveBeenCalledTimes(1);
  });

  it('offers the winners once there are names', () => {
    renderSheet();
    fireEvent.click(row('Who played'));
    expect(within(sheet('Who played')).queryByRole('group', { name: 'Who won' })).toBeNull();
    fireEvent.change(within(sheet('Who played')).getAllByRole('textbox')[0], { target: { value: 'Jess' } });
    expect(within(sheet('Who played')).getByRole('group', { name: 'Who won' })).toBeInTheDocument();
    expect(within(sheet('Who played')).getByRole('checkbox', { name: 'Jess' })).toBeInTheDocument();
  });

  it('takes the player tapped away', () => {
    renderSheet(PLAY);
    fireEvent.click(row('Who played'));
    const players = sheet('Who played');
    expect(
      within(players)
        .getAllByRole('textbox')
        .map((b) => (b as HTMLInputElement).value),
    ).toEqual(['Jess', 'Maya', 'Sam']);
    fireEvent.click(within(players).getByRole('button', { name: 'Remove Player 2' }));
    expect(
      within(players)
        .getAllByRole('textbox')
        .map((b) => (b as HTMLInputElement).value),
    ).toEqual(['Jess', 'Sam']);
  });

  it('takes a player away, never the last, and adds up to 20', () => {
    renderSheet();
    fireEvent.click(row('Who played'));
    const players = sheet('Who played');
    expect(within(players).getAllByRole('textbox')).toHaveLength(2);
    fireEvent.click(within(players).getByRole('button', { name: 'Remove Player 2' }));
    expect(within(players).getAllByRole('textbox')).toHaveLength(1);
    expect(within(players).queryByRole('button', { name: /^Remove/ })).toBeNull();
    for (let i = 1; i < 20; i++) fireEvent.click(within(players).getByRole('button', { name: 'Add player' }));
    expect(within(players).getAllByRole('textbox')).toHaveLength(20);
    expect(within(players).queryByRole('button', { name: 'Add player' })).toBeNull();
  });

  it('closes on the ✕ with nothing saved', () => {
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(log.log).not.toHaveBeenCalled();
  });
});

describe('a play from the log', () => {
  it('has no link to the log, as it is already there', () => {
    renderSheet(PLAY);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows its day, players winners first, winner and scores', () => {
    renderSheet(PLAY);
    expect(sheet('Edit a play of Azul')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Date/).closest('label')).toHaveTextContent(/Dec 14/);
    expect(row('Who played')).toHaveTextContent('Maya,Jess,Sam');
    expect(row('Who played').querySelectorAll('svg.text-crown')).toHaveLength(1);
    expect(row('Scores')).toHaveTextContent('Maya 99 · Jess 97 · Sam 65');
  });

  it('saves an edit of its scores under its own id', () => {
    renderSheet(PLAY);
    fireEvent.click(row('Scores'));
    const scores = sheet('Scores');
    fireEvent.change(within(scores).getByLabelText('Jess'), { target: { value: ' 1,000 ' } });
    fireEvent.change(within(scores).getByLabelText('Sam'), { target: { value: 'lots' } });
    done();
    expect(row('Scores')).toHaveTextContent('Maya 99 · Jess 1000 · Sam –');
    crown('Jess');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.log).not.toHaveBeenCalled();
    expect(log.edit).toHaveBeenCalledWith({
      id: PLAY.id,
      gameId: 'azul',
      part: '',
      playedOn: '2026-12-14',
      players: [
        { name: 'Jess', score: 1000, won: true },
        { name: 'Maya', score: 99, won: true },
        { name: 'Sam', score: null, won: false },
      ],
    });
  });

  it('takes a winner’s tick off again', () => {
    renderSheet(PLAY);
    fireEvent.click(row('Who played'));
    const maya = within(sheet('Who played')).getByRole('checkbox', { name: 'Maya' });
    expect(maya).toBeChecked();
    expect(maya.closest('label')!.querySelector('.text-crown')).not.toBeNull();
    expect(
      within(sheet('Who played'))
        .getByRole('checkbox', { name: 'Jess' })
        .closest('label')!
        .querySelector('.text-crown'),
    ).toBeNull();
    fireEvent.click(maya);
    expect(maya).not.toBeChecked();
    done();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it.each([
    ['Bartholomew Fitzgerald-Smythe', 'Bartholomew Fitzgerald-S'],
    ['   Bartholomew Fitzgerald-S', 'Bartholomew Fitzgerald-S'],
    ['Bartholomew Fitzgerald S Smythe', 'Bartholomew Fitzgerald S'],
    ['Bartholomew Fitzgerald  Smythe', 'Bartholomew Fitzgerald'],
  ])('cuts a pasted name, %j, to the longest the log takes', (typed, saved) => {
    renderSheet(PLAY);
    fireEvent.click(row('Who played'));
    const box = within(sheet('Who played')).getAllByRole('textbox')[0] as HTMLInputElement;
    // A paste can be longer than the box's maxLength allows a typist.
    box.removeAttribute('maxLength');
    fireEvent.change(box, { target: { value: typed } });
    done();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.edit.mock.calls[0][0].players[0].name).toBe(saved);
  });

  it('takes a total cleared from its box as none', () => {
    renderSheet(PLAY);
    fireEvent.click(row('Scores'));
    fireEvent.change(within(sheet('Scores')).getByLabelText('Sam'), { target: { value: ' ' } });
    done();
    expect(row('Scores')).toHaveTextContent('Sam –');
  });

  it('a player added to a scored play has no total yet', () => {
    renderSheet(PLAY);
    name(['Jess', 'Maya', 'Sam', 'Leo']);
    expect(row('Scores')).toHaveTextContent('Sam 65 · Leo –');
  });

  it('deletes it only once that is confirmed', () => {
    renderSheet(PLAY);
    fireEvent.click(screen.getByRole('button', { name: 'Delete play' }));
    const ask = sheet('Delete this play?');
    expect(ask).toHaveTextContent('It goes from the log of Azul.');
    expect(within(ask).getByRole('button', { name: 'Delete play' })).toHaveClass('text-danger-fg');
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(log.remove).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete play' }));
    fireEvent.click(within(sheet('Delete this play?')).getByRole('button', { name: 'Delete play' }));
    expect(log.remove).toHaveBeenCalledWith(PLAY.id);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(['Who played', 'Scores'])('keeps every name out of an aria-label with %s open (#354)', (open) => {
    const { baseElement } = renderSheet(PLAY);
    fireEvent.click(row(open));
    const labels = [...baseElement.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'));
    for (const n of ['Jess', 'Maya', 'Sam']) expect(labels.join(' ')).not.toContain(n);
  });

  it('remembers none of a pad’s seat names, and takes a name’s control characters out', () => {
    renderSheet({ ...PLAY, players: [P2('Player 2', true), P2('Jess\u0007', false)] });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.edit.mock.calls[0][0].players.map((p) => p.name)).toEqual(['Player 2', 'Jess']);
    expect(rememberedNames()).toEqual(['Jess']);
  });

  it('holds back a score the log can’t take', () => {
    renderSheet(PLAY);
    fireEvent.click(row('Scores'));
    fireEvent.change(within(sheet('Scores')).getByLabelText('Sam'), { target: { value: '-1000001' } });
    done();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('A score is at most a million either way');
    fireEvent.click(row('Scores'));
    fireEvent.change(within(sheet('Scores')).getByLabelText('Sam'), { target: { value: '-1000000' } });
    done();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('tells the page which play it queued, saved or deleted', () => {
    const onQueued = vi.fn();
    const { unmount } = render(
      <MemoryRouter>
        <PlayLogContext.Provider value={log}>
          <LogPlaySheet game={GAME} play={PLAY} onQueued={onQueued} onClose={onClose} />
        </PlayLogContext.Provider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onQueued).toHaveBeenLastCalledWith(PLAY.id);
    unmount();
    render(
      <MemoryRouter>
        <PlayLogContext.Provider value={log}>
          <LogPlaySheet game={GAME} play={PLAY} onQueued={onQueued} onClose={onClose} />
        </PlayLogContext.Provider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete play' }));
    fireEvent.click(within(sheet('Delete this play?')).getByRole('button', { name: 'Delete play' }));
    expect(onQueued).toHaveBeenCalledTimes(2);
  });
});

describe('a co-op game', () => {
  const COOP = { gameId: 'pandemic', part: '', name: 'Pandemic', img: '/art/pandemic.webp', coop: true };
  const outcome = (label: string) => screen.getByRole('radio', { name: label });

  it('asks whether the table won, never who did, and saves a loss', () => {
    renderSheet(undefined, COOP);
    name(['Jess', 'Sam']);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Say whether you won to save the play');
    fireEvent.click(row('Who played'));
    expect(within(sheet('Who played')).queryByRole('checkbox')).toBeNull();
    done();
    fireEvent.click(outcome('We lost'));
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(save);
    expect(log.log.mock.calls[0][0].players).toEqual([
      { name: 'Jess', score: null, won: false },
      { name: 'Sam', score: null, won: false },
    ]);
  });

  it('crowns everyone for a win', () => {
    renderSheet(undefined, COOP);
    name(['Jess', 'Sam']);
    fireEvent.click(outcome('We won'));
    expect(row('Who played').querySelectorAll('svg.text-crown')).toHaveLength(2);
    // The crown marks the win's button, never the loss's.
    expect(outcome('We won').closest('label')!.querySelector('svg')).not.toBeNull();
    expect(outcome('We lost').closest('label')!.querySelector('svg')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.log.mock.calls[0][0].players.every((p) => p.won)).toBe(true);
  });

  it('picks neither end for a play only some won, such as one with a traitor', () => {
    renderSheet({ ...PLAY, gameId: 'pandemic', players: [P2('Jess', true), P2('Sam', false)] }, COOP);
    // Neither is checked, so a tap on either one counts.
    expect(outcome('We won')).not.toBeChecked();
    expect(outcome('We lost')).not.toBeChecked();
    // Saved for another change, each seat keeps what the play said of it.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.edit.mock.calls[0][0].players.map((p) => p.won)).toEqual([true, false]);
  });

  it.each([
    ['We won', true],
    ['We lost', false],
  ])('gives every seat of a mixed play %s when the owner taps it', (label, won) => {
    renderSheet({ ...PLAY, gameId: 'pandemic', players: [P2('Jess', true), P2('Sam', false)] }, COOP);
    fireEvent.click(outcome(label));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.edit.mock.calls[0][0].players.map((p) => p.won)).toEqual([won, won]);
  });

  it.each([
    ['We won', true],
    ['We lost', false],
  ])('opens a logged play on %s', (label, won) => {
    renderSheet({ ...PLAY, gameId: 'pandemic', players: [P2('Jess', won), P2('Sam', won)] }, COOP);
    expect(outcome(label)).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(log.edit.mock.calls[0][0].players.map((p) => p.won)).toEqual([won, won]);
  });
});

describe('leaving a play half typed', () => {
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));

  it('closes at once when nothing was typed', () => {
    renderSheet();
    close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before dropping typed names, and closes on Discard edits', () => {
    renderSheet();
    name(['Jess']);
    close();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sheet('Log a play of Azul')).toBeInTheDocument();
    close();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before dropping a co-op result switched from won to lost', () => {
    const coop = { gameId: 'pandemic', part: '', name: 'Pandemic', img: '/art/pandemic.webp', coop: true };
    renderSheet({ ...PLAY, gameId: 'pandemic', players: [P2('Jess', true), P2('Sam', true)] }, coop);
    fireEvent.click(screen.getByRole('radio', { name: 'We lost' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Edit play' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Discard edits' })).toBeInTheDocument();
  });

  it('asks before the plays link leaves the sheet', () => {
    renderSheet();
    name(['Jess']);
    fireEvent.click(screen.getByRole('link', { name: 'View this game’s plays' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the plays link', () => {
  const link = () => screen.getByRole('link', { name: 'View this game’s plays' });

  it('is left to the browser on a clean sheet, so it can open in a new tab', () => {
    renderSheet();
    expect(fireEvent.click(link(), { metaKey: true })).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays where it is until the typed names are dropped', () => {
    const Path = () => <output>{useLocation().pathname}</output>;
    render(
      <MemoryRouter>
        <PlayLogContext.Provider value={log}>
          <LogPlaySheet game={GAME} onClose={onClose} />
          <Path />
        </PlayLogContext.Provider>
      </MemoryRouter>,
    );
    name(['Jess']);
    const path = () => document.querySelector('output')!.textContent;
    fireEvent.click(link());
    expect(path()).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(path()).toBe('/plays');
  });
});
