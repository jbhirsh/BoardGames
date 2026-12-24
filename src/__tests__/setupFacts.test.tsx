import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { TURN_MAX, TURN_MIN } from '../../api/_lib/cardBodies';
import { storedCard } from '../../api/_lib/storedCard';
import ReviewCardsSheet from '../components/ReviewCardsSheet';
import type { OwnerCard } from '../client/gameCardsApi';
import { readCard, type SetupCardJson } from '../data/gameCards';
import * as page from '../data/gameCards';
import { cardOf, factsOf, isChanged, longerTurn, rowsOf, shorterTurn, withFacts, type Facts } from '../utils/cardEdit';
import { MAX_LENGTH, MIN_LENGTH } from '../utils/tableTimer';

const api = vi.hoisted(() => ({ saveCard: vi.fn(), discardCard: vi.fn() }));
vi.mock('../client/gameCardsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../client/gameCardsApi')>()),
  saveCard: api.saveCard,
  discardCard: api.discardCard,
}));

// A setup card's facts about who starts and the timer (#575): how they are stored, edited and shown.

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SOURCE = { book: 1, page: 1, quote: 'Team Glad goes first.' };
const SETUP: SetupCardJson = {
  counts: [4],
  levels: false,
  lines: [{ id: 's1', text: ['Shuffle.'], counts: null, level: null, starts: false, sources: [] }],
};
const POETRY: SetupCardJson = {
  ...SETUP,
  starter: { text: 'The oldest player begins.', sources: [{ ...SOURCE, page: 2, quote: 'The oldest begins.' }] },
  teams: true,
  teamTimer: true,
  turnSeconds: 90,
  teamNames: ['Team Glad', 'Team Mad'],
  startingTeam: { text: 'Team Glad goes first.', sources: [SOURCE] },
};
const NONE: Facts = {
  rulesStart: false,
  starter: '',
  teams: false,
  teamTimer: false,
  turnSeconds: null,
  names: ['', ''],
  startingTeam: '',
};

describe('the stored facts', () => {
  it('are kept by the save check and read back by the page', () => {
    expect(storedCard('setup', POETRY)).toEqual({ card: POETRY });
    expect(readCard('setup', JSON.stringify(POETRY))).toEqual(POETRY);
  });

  it('hold the timer to its own bounds', () => {
    expect([TURN_MIN, TURN_MAX]).toEqual([MIN_LENGTH, MAX_LENGTH]);
    expect([page.TURN_MIN, page.TURN_MAX]).toEqual([MIN_LENGTH, MAX_LENGTH]);
  });

  it.each([
    ['a short turn', { turnSeconds: 4 }],
    ['a long turn', { turnSeconds: 601 }],
    ['one team name', { teamNames: ['Team Glad'] }],
    ['a blank starter', { starter: { text: '', sources: [] } }],
    ['a starter with no sources', { starter: { text: 'Youngest first.' } }],
    ['teams as words', { teams: 'yes' }],
    ['a timer as words', { teamTimer: 'yes' }],
    ['a blank starting team', { startingTeam: { text: '', sources: [] } }],
  ])('refuses %s', (_, wrong) => {
    const card = { ...SETUP, teamTimer: true, teamNames: ['A', 'B'], ...wrong };
    expect(storedCard('setup', card)).toHaveProperty('problem');
    expect(readCard('setup', JSON.stringify(card))).toBeNull();
  });

  it('refuses team names without the two-team timer', () => {
    expect(storedCard('setup', { ...SETUP, teamNames: ['A', 'B'] })).toEqual({
      problem: 'the card is not a setup card (teamTimer: team names go with the two-team timer)',
    });
  });

  it('refuses a starting team with no team names', () => {
    expect(storedCard('setup', { ...SETUP, teamTimer: true, startingTeam: POETRY.startingTeam })).toEqual({
      problem: 'the card is not a setup card (startingTeam: a starting team needs the team names)',
    });
  });

  it.each([
    ['the starter', { starter: { text: '<b>Me</b>', sources: [] } }, 'who starts'],
    ['the starting team', { teamNames: ['A', 'B'], startingTeam: { text: '<b>A</b>', sources: [] } }, 'who starts'],
    ['a team name', { teamNames: ['<b>A</b>', 'B'] }, 'a team name'],
  ])('refuses markup in %s', (_, wrong, what) => {
    const result = storedCard('setup', { ...SETUP, teamTimer: true, ...wrong });
    expect('problem' in result && result.problem).toContain(what);
  });
});

describe('editing the facts', () => {
  it('reads a card with none as all off', () => {
    expect(factsOf(SETUP)).toEqual(NONE);
    expect(withFacts(SETUP, NONE)).toEqual({ card: SETUP });
  });

  it('gives back the card it read', () => {
    expect(withFacts(POETRY, factsOf(POETRY))).toEqual({ card: POETRY });
  });

  it('keeps a sentence’s source when its words change, and gives a new one none', () => {
    const edited = withFacts(POETRY, { ...factsOf(POETRY), starter: ' The youngest begins. ' });
    expect(edited).toEqual({
      card: { ...POETRY, starter: { ...POETRY.starter!, text: 'The youngest begins.' } },
    });
    expect(withFacts(SETUP, { ...NONE, rulesStart: true, starter: 'Me.' })).toEqual({
      card: { ...SETUP, starter: { text: 'Me.', sources: [] } },
    });
  });

  it('drops the starter when a player is picked, and the team facts with the two-team timer', () => {
    expect(withFacts(POETRY, { ...factsOf(POETRY), rulesStart: false, teamTimer: false })).toEqual({
      card: { ...SETUP, teams: true, turnSeconds: 90 },
    });
  });

  it('trims the team names and the sentence about them', () => {
    const facts = { ...NONE, teamTimer: true, names: [' Red ', ' Blue '] as [string, string] };
    expect(withFacts(SETUP, { ...facts, startingTeam: ' Red starts. ' })).toEqual({
      card: {
        ...SETUP,
        teamTimer: true,
        teamNames: ['Red', 'Blue'],
        startingTeam: { text: 'Red starts.', sources: [] },
      },
    });
  });

  it('saves a two-team timer with no names', () => {
    expect(withFacts(SETUP, { ...NONE, teamTimer: true })).toEqual({ card: { ...SETUP, teamTimer: true } });
  });

  it.each([
    [{ rulesStart: true, starter: '  ' }, 'Write what the rules say about who starts, or choose Pick.'],
    [{ teamTimer: true, names: ['Red', ' '] }, 'Fill in both team names, or neither.'],
    [{ teamTimer: true, names: ['', 'Blue'] }, 'Fill in both team names, or neither.'],
    [{ teamTimer: true, startingTeam: 'Red starts.' }, 'Add both team names before the starting team.'],
  ] as const)('refuses %o', (wrong, problem) => {
    const facts = { ...NONE, ...wrong } as Facts;
    expect(withFacts(SETUP, facts)).toEqual({ problem });
    expect(cardOf('setup', SETUP, rowsOf('setup', SETUP), facts)).toEqual({ problem });
    expect(isChanged('setup', SETUP, rowsOf('setup', SETUP), facts)).toBe(true);
  });

  it('counts a change of facts as a change, and words typed into a hidden field as none', () => {
    const rows = rowsOf('setup', POETRY);
    expect(isChanged('setup', POETRY, rows, factsOf(POETRY))).toBe(false);
    expect(isChanged('setup', POETRY, rows, { ...factsOf(POETRY), teams: false })).toBe(true);
    expect(isChanged('setup', SETUP, rowsOf('setup', SETUP), { ...NONE, names: ['A', 'B'] })).toBe(false);
  });

  it('steps a turn by 5 seconds, from a minute, down to no timer', () => {
    expect([longerTurn(null), longerTurn(90), longerTurn(600)]).toEqual([60, 95, 600]);
    expect([shorterTurn(90), shorterTurn(10), shorterTurn(5)]).toEqual([85, 5, null]);
  });
});

const owner = (card: SetupCardJson, status: OwnerCard['status'] = 'draft') =>
  ({ kind: 'setup', status, body: JSON.stringify(card), card, tooLong: [] }) as OwnerCard;

function sheet(card: SetupCardJson, status?: OwnerCard['status']) {
  const onChange = vi.fn();
  render(
    <MemoryRouter>
      <ReviewCardsSheet
        gameId="poetry"
        name="Poetry"
        cards={[owner(card, status)]}
        unsourced={[]}
        drafting={[]}
        generating={false}
        onGenerate={vi.fn()}
        onChange={onChange}
        onClose={vi.fn()}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Setup/ }));
  return within(screen.getByRole('region', { name: 'Start and timer' }));
}

describe('the review sheet', () => {
  it('shows each fact, with its sentences and pages', () => {
    const facts = sheet(POETRY);
    for (const words of [
      'Rules say',
      'The oldest player begins.',
      'Team Glad, Team Mad',
      '90 s',
      'Starting team',
      'p.2',
      'p.1',
    ])
      expect(facts.getByText(words)).toBeInTheDocument();
    expect(facts.getAllByText('On')).toHaveLength(2);
  });

  it('shows a card with none as picked, off and no timer', () => {
    const facts = sheet(SETUP);
    expect(facts.getByText('Pick a player')).toBeInTheDocument();
    expect(facts.getAllByText('Off')).toHaveLength(2);
    expect(facts.getByText('None')).toBeInTheDocument();
    expect(facts.queryByText('Team names')).toBeNull();
    expect(facts.queryByText('Starting team')).toBeNull();
  });

  it('edits every fact with Setup’s pencil and saves them on the card', async () => {
    api.saveCard.mockResolvedValue({ ok: true, data: null });
    sheet(SETUP);
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    const facts = within(screen.getByRole('region', { name: 'Start and timer' }));
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.click(facts.getByRole('button', { name: 'Rules say' }));
    fireEvent.change(facts.getByLabelText('What the rules say about who starts'), { target: { value: 'Me.' } });
    fireEvent.click(facts.getByRole('switch', { name: 'Teams in Pick a player' }));
    fireEvent.click(facts.getByRole('switch', { name: 'Two-team timer' }));
    fireEvent.click(facts.getByRole('button', { name: 'More seconds' }));
    fireEvent.click(facts.getByRole('button', { name: 'More seconds' }));
    fireEvent.click(facts.getByRole('button', { name: 'Fewer seconds' }));
    fireEvent.change(facts.getByLabelText('First team'), { target: { value: 'Red' } });
    fireEvent.change(facts.getByLabelText('Second team'), { target: { value: 'Blue' } });
    fireEvent.change(facts.getByLabelText('Starting team'), { target: { value: 'Red starts.' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.saveCard).toHaveBeenCalled());
    expect(JSON.parse(api.saveCard.mock.calls[0]![2] as string)).toEqual({
      ...SETUP,
      starter: { text: 'Me.', sources: [] },
      teams: true,
      teamTimer: true,
      turnSeconds: 60,
      teamNames: ['Red', 'Blue'],
      startingTeam: { text: 'Red starts.', sources: [] },
    });
  });

  it('has nothing to choose about who starts in a game with no first player', () => {
    const facts = sheet({ ...SETUP, nobodyStarts: true });
    expect(facts.getByText('Nobody')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    const editor = within(screen.getByRole('region', { name: 'Start and timer' }));
    expect(editor.getByText('Nobody')).toBeInTheDocument();
    expect(editor.queryByRole('button', { name: 'Rules say' })).toBeNull();
  });

  it('stops the stepper at no timer and at the longest turn', () => {
    sheet({ ...SETUP, turnSeconds: 600 });
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    expect(screen.getByRole('button', { name: 'More seconds' })).toBeDisabled();
    cleanup();
    sheet(SETUP);
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    expect(screen.getByRole('button', { name: 'Fewer seconds' })).toBeDisabled();
  });

  it('keeps each sentence’s page beside it while editing', () => {
    sheet(POETRY);
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    const editor = within(screen.getByRole('region', { name: 'Start and timer' }));
    expect(editor.getByText('p.2')).toBeInTheDocument();
    expect(editor.getByText('p.1')).toBeInTheDocument();
  });

  it('shows a sentence under its own heading, with the rulebook’s words', () => {
    const facts = sheet(POETRY);
    expect(facts.getByText('Starting team')).toHaveTextContent(/^Starting team$/);
    expect(facts.getByText('The oldest begins.')).toBeInTheDocument();
  });

  it('follows the choice of who starts and the turn’s length while editing', () => {
    sheet({ ...SETUP, turnSeconds: 90 });
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    const editor = within(screen.getByRole('region', { name: 'Start and timer' }));
    expect(editor.getByText('90 s')).toBeInTheDocument();
    fireEvent.click(editor.getByRole('button', { name: 'Rules say' }));
    const words = editor.getByLabelText('What the rules say about who starts');
    fireEvent.blur(words);
    expect(words).not.toHaveAttribute('style');
    fireEvent.click(editor.getByRole('button', { name: 'Pick' }));
    expect(editor.queryByLabelText('What the rules say about who starts')).toBeNull();
    for (let i = 0; i < 18; i++) fireEvent.click(editor.getByRole('button', { name: 'Fewer seconds' }));
    expect(editor.getByText('None')).toBeInTheDocument();
  });

  it('forgets the edited facts on Cancel', () => {
    sheet(SETUP);
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Two-team timer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit setup' }));
    expect(screen.getByRole('switch', { name: 'Two-team timer' })).not.toBeChecked();
  });

  it('gives only Setup’s pencil the facts', () => {
    render(
      <MemoryRouter>
        <ReviewCardsSheet
          gameId="poetry"
          name="Poetry"
          cards={[
            {
              kind: 'scoring',
              status: 'draft',
              body: '{}',
              tooLong: [],
              card: { rules: [{ id: 'r1', text: 'Win.', counts: null, outcome: null, sources: [] }] },
            } as unknown as OwnerCard,
          ]}
          unsourced={[]}
          drafting={[]}
          generating={false}
          onGenerate={vi.fn()}
          onChange={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Scoring Rules/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit rules' }));
    expect(screen.queryByRole('region', { name: 'Start and timer' })).toBeNull();
  });

  it('says nothing of the facts when another part is discarded', () => {
    render(
      <MemoryRouter>
        <ReviewCardsSheet
          gameId="poetry"
          name="Poetry"
          cards={[
            { kind: 'howto', status: 'approved', body: '{}', card: { lines: [] }, tooLong: [] } as unknown as OwnerCard,
          ]}
          unsourced={[]}
          drafting={[]}
          generating={false}
          onGenerate={vi.fn()}
          onChange={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^How to Play/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard how to play' }));
    expect(screen.getByText(/Visitors stop seeing/)).not.toHaveTextContent('Who starts');
  });

  it('says the facts go with Setup when an approved card is discarded', () => {
    sheet(POETRY, 'approved');
    fireEvent.click(screen.getByRole('button', { name: 'Discard setup' }));
    expect(
      screen.getByText(
        'Visitors stop seeing Setup as soon as it is gone, and it has to be generated again. Who starts, teams and the timer go with Setup.',
      ),
    ).toBeInTheDocument();
  });
});
