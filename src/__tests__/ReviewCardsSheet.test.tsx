import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ReviewCardsSheet from '../components/ReviewCardsSheet';
import type { OwnerCard } from '../client/gameCardsApi';
import { readCard, type CardKind } from '../data/gameCards';

const api = vi.hoisted(() => ({ saveCard: vi.fn(), discardCard: vi.fn() }));
vi.mock('../client/gameCardsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../client/gameCardsApi')>()),
  saveCard: api.saveCard,
  discardCard: api.discardCard,
}));

// The review sheet's parts (#517): what each says under its name, the calculator's live preview and Inputs.

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const SRC = { sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row' }] };
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [{ id: 'a', text: ['Deal ', { n: '5' }, ' tiles.'], counts: null, level: null, starts: false, ...SRC }],
};
const SCORING = { rules: [{ id: 'r', text: 'A row is **2** points', outcome: null, ...SRC }] };
const HOWTO = {
  lines: [
    { id: 'h1', section: 'goal', text: 'Fill your rows first.', counts: null, level: null, ...SRC },
    {
      id: 'h2',
      section: 'turn',
      text: 'Take tiles from one factory.',
      counts: null,
      level: null,
      sources: [{ book: 1, page: 3, quote: 'Complete a horizontal row' }],
    },
    { id: 'h3', section: 'turn', text: 'With **2** players, use the short board.', counts: [2], level: null, ...SRC },
    {
      id: 'h4',
      section: 'first',
      text: 'A line the owner wrote.',
      counts: null,
      level: null,
      sources: [],
    },
  ],
};
const BOARD = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
};
const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [
    {
      id: 'eggs',
      label: 'Eggs',
      rate: { count: 1, points: 1 },
      held: null,
      sources: [{ book: 1, page: 8, quote: 'Complete a horizontal row' }],
    },
    {
      id: 'tuck',
      label: 'Tucked cards',
      rate: { count: 1, points: 1 },
      held: null,
      sources: [{ book: 1, page: 8, quote: 'Complete a horizontal row' }],
    },
    {
      id: 'bonus',
      label: 'Bonus cards',
      rate: null,
      held: null,
      sources: [{ book: 1, page: 9, quote: 'Complete a horizontal row' }],
    },
  ],
};
const TEAMS = {
  type: 'teams',
  unit: 'points',
  turns: 3,
  turnsLabel: 'Turns each',
  kinds: [{ id: 'points', label: 'Points', note: '1 point each', points: 1, to: 'self', sources: [] }],
  names: null,
  bands: null,
  twoPlayer: null,
  target: null,
  turnSeconds: 45,
  ...SRC,
};
const NONE = { type: 'none', why: 'A co-op: you win or lose together.', sources: [] };
const CUSTOM = { type: 'needs-custom', reason: 'Scores multiply per color.', ...SRC };

const owner = (kind: CardKind, status: 'draft' | 'approved', body: object | string): OwnerCard => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { kind, status, body: text, card: readCard(kind, text), tooLong: [] };
};
const all = (calculator: object, status: 'draft' | 'approved' = 'draft') => [
  owner('setup', status, SETUP),
  owner('scoring', status, SCORING),
  owner('calculator', status, calculator),
  owner('howto', status, HOWTO),
];

function review(
  cards: OwnerCard[],
  unsourced: { kind: string; text: string; reason: string }[] = [],
  gameId = 'azul-test',
  extra: { generating?: boolean; drafting?: CardKind[]; onGenerate?: (kind: string) => void; part?: string } = {},
) {
  render(
    <MemoryRouter>
      <ReviewCardsSheet
        gameId={gameId}
        part={extra.part}
        name="Azul"
        cards={cards}
        unsourced={unsourced}
        generating={extra.generating ?? false}
        drafting={extra.drafting ?? []}
        onGenerate={extra.onGenerate ?? vi.fn()}
        onChange={vi.fn()}
        onClose={vi.fn()}
      />
    </MemoryRouter>,
  );
  return screen.getByRole('dialog', { name: 'Review cards for Azul' });
}
const part = (sheet: HTMLElement, name: string) => within(sheet).getByRole('region', { name });
const open = (sheet: HTMLElement, name: string) =>
  fireEvent.click(within(part(sheet, name)).getByRole('button', { name: (label: string) => label.startsWith(name) }));

describe('what each part says under its name', () => {
  it('says the setup and the rules were written, with every quote found', () => {
    const sheet = review(all(BOARD));
    expect(within(part(sheet, 'Setup')).getByText('Draft: 1 step')).toBeInTheDocument();
    expect(within(part(sheet, 'Scoring Rules')).getByText('Draft: 1 rule')).toBeInTheDocument();
    expect(within(part(sheet, 'Score Calculator')).getByText('Draft: Scoreboard')).toBeInTheDocument();
  });

  it('marks a draft amber with a dot', () => {
    const sheet = review(all(BOARD));
    const draft = within(part(sheet, 'Setup')).getByText('Draft: 1 step').closest('span.flex')!;
    expect(draft).toHaveClass('text-warn-fg');
    expect(draft.firstElementChild).toHaveClass('bg-warn-fg', 'rounded-full');
  });

  it('marks an approved part green with a check', () => {
    const done = review(all(BOARD, 'approved'));
    const approved = within(part(done, 'Score Calculator')).getByText('Approved: Scoreboard').closest('span.flex')!;
    expect(approved).toHaveClass('text-ok-fg');
    expect(approved.firstElementChild).toHaveClass('text-ok-fg');
  });

  it('does not make the line a live region inside the button that opens the part', () => {
    const sheet = review(all(BOARD));
    expect(within(sheet).queryByRole('status')).not.toBeInTheDocument();
  });

  it('says in amber how many lines were left out when the quote was not found, and lists them', () => {
    const sheet = review(all(BOARD), [{ kind: 'scoring', text: 'The game ends after a row', reason: 'no quote' }]);
    const line = within(part(sheet, 'Scoring Rules')).getByText('Draft: 1 rule, 1 quote not found');
    expect(line.closest('span.flex')).toHaveClass('text-warn-fg');
    expect(within(part(sheet, 'Setup')).getByText('Draft: 1 step')).toBeInTheDocument();
    open(sheet, 'Scoring Rules');
    expect(within(sheet).getByText(/Left out, quote not found on its page: The game ends after a row/)).toBeVisible();
  });

  it('says a part with no card is not written, in amber, and cannot be opened', () => {
    const sheet = review([owner('setup', 'draft', SETUP), owner('calculator', 'draft', BOARD)]);
    const rules = part(sheet, 'Scoring Rules');
    const line = within(rules).getByText('Not written');
    expect(line.closest('span.flex')).toHaveClass('text-warn-fg');
    expect(within(rules).getByRole('button', { name: /^Scoring Rules/ })).toBeDisabled();
  });

  it('says a part the page cannot read is not written, and offers only Discard', () => {
    const sheet = review([owner('setup', 'draft', '{"nope":1}'), owner('calculator', 'draft', BOARD)]);
    expect(within(part(sheet, 'Setup')).getByText('Not written: unreadable, discard it')).toBeInTheDocument();
    open(sheet, 'Setup');
    expect(within(sheet).queryByRole('button', { name: 'Approve setup' })).not.toBeInTheDocument();
  });

  it('says Approved for an approved part, still green', () => {
    const sheet = review(all(BOARD, 'approved'));
    const line = within(part(sheet, 'Setup')).getByText('Approved: 1 step');
    expect(line.closest('span.flex')).toHaveClass('text-ok-fg');
    expect(within(part(sheet, 'Score Calculator')).getByText('Approved: Scoreboard')).toBeVisible();
  });
});

describe('a sentence that is too long', () => {
  const FACTS = {
    ...SETUP,
    starter: { text: 'The youngest player goes first.', ...SRC },
    startingTeam: { text: 'The oldest team goes first.', ...SRC },
  };
  const NOTE = '28 words, over 20';
  const long = (kind: CardKind, body: object, lines: string[]) => ({
    ...owner(kind, 'draft', body),
    tooLong: lines.map((line) => ({ line, note: NOTE })),
  });
  /** The words of the line each mark is under. */
  const marked = (region: HTMLElement) =>
    within(region)
      .queryAllByText(NOTE)
      .map((mark) => mark.parentElement!.textContent.split(NOTE)[0]);

  it('is marked in amber under its own line, in each part', () => {
    const cards = [
      long('setup', FACTS, ['a', 'starter', 'startingTeam']),
      long('scoring', SCORING, ['r']),
      owner('calculator', 'draft', BOARD),
      long('howto', HOWTO, ['h2']),
    ];
    const sheet = review(cards);
    for (const [name, lines] of [
      ['Setup', ['Deal 5 tiles.', 'The youngest player goes first.', 'Starting teamThe oldest team goes first.']],
      ['Scoring Rules', ['A row is 2 points']],
      ['How to play', ['Take tiles from one factory.']],
    ] as const) {
      open(sheet, name);
      expect(marked(part(sheet, name)), name).toEqual(lines);
    }
    for (const mark of within(sheet).getAllByText(NOTE)) expect(mark).toHaveClass('text-warn-fg');
  });

  it('counts the lines under the part’s name, a line with two problems once', () => {
    const two = long('howto', HOWTO, ['h1', 'h2']);
    two.tooLong.push({ line: 'h2', note: 'An aside of 9 words, over 8, interrupts it' });
    const sheet = review([owner('setup', 'draft', SETUP), two]);
    const line = within(part(sheet, 'How to play')).getByText('Draft: 4 lines, 2 too long');
    expect(line.closest('span.flex')).toHaveClass('text-warn-fg');
    expect(within(part(sheet, 'Setup')).getByText('Draft: 1 step')).toBeInTheDocument();
    open(sheet, 'How to play');
    // The second note of a line stands a little off the first.
    const aside = within(sheet).getByText('An aside of 9 words, over 8, interrupts it');
    expect(aside).toBeVisible();
    expect(aside).toHaveClass('mt-1');
    expect(aside.previousElementSibling).toHaveTextContent(NOTE);
    expect(aside.previousElementSibling).not.toHaveClass('mt-1');
  });

  it('is in sight when the part opens, when it is for some player counts or for experienced players only', () => {
    const line = SETUP.lines[0];
    const setup = {
      ...SETUP,
      levels: true,
      lines: [line, { ...line, id: 'b', counts: [3], level: 'experienced' }],
    };
    const scoring = { rules: [SCORING.rules[0], { ...SCORING.rules[0], id: 'r2', counts: [3] }] };
    const howto = { lines: [HOWTO.lines[0], { ...HOWTO.lines[1], counts: [3] }] };
    const sheet = review([long('setup', setup, ['b']), long('scoring', scoring, ['r2']), long('howto', howto, ['h2'])]);
    for (const name of ['Setup', 'Scoring Rules', 'How to play']) {
      open(sheet, name);
      expect(within(part(sheet, name)).getByText(NOTE), name).toBeVisible();
    }
  });

  it('does not stop the part from being approved', () => {
    const sheet = review([long('scoring', SCORING, ['r'])]);
    open(sheet, 'Scoring Rules');
    expect(within(sheet).getByRole('button', { name: 'Approve rules' })).toBeEnabled();
  });
});

describe('the line over the parts', () => {
  it('has none: each part says its own state', () => {
    const sheet = review(all(BOARD));
    expect(within(sheet).queryByText(/Only you see it until you approve|Visitors see these/)).toBeNull();
  });
});

describe('the Score Calculator part', () => {
  it('previews a scoreboard live, then lists what it is given and where each value comes from', () => {
    const sheet = review(all(BOARD));
    open(sheet, 'Score Calculator');
    const calc = part(sheet, 'Score Calculator');
    expect(within(calc).getByRole('heading', { name: 'Live preview' })).toBeVisible();
    const preview = within(calc).getByRole('group', { name: 'Live preview' });
    fireEvent.click(within(preview).getByRole('button', { name: 'Start' }));
    expect(within(preview).getAllByRole('spinbutton').length).toBe(2);
    expect(within(calc).getByRole('heading', { name: 'Inputs' })).toBeVisible();
    const item = within(calc).getByText('Ends at 15').closest('li')!;
    expect(within(item).getByText(SRC.sources[0].quote).tagName).toBe('Q');
    expect(within(item).queryByText('From the scoring rules')).not.toBeInTheDocument();
    expect(within(item).getByText('p.6')).toBeInTheDocument();
    const typed = within(calc).getByText('Players’ names').closest('li')!;
    expect(within(typed).getByText('Typed in by the players')).toBeInTheDocument();
    expect(within(typed).queryByText(/^p\./)).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it('lists a score sheet’s categories, a rate worked out in the singular', () => {
    const sheet = review(all(SHEET));
    open(sheet, 'Score Calculator');
    const calc = part(sheet, 'Score Calculator');
    expect(within(calc).getByText('1 egg = 1 pt')).toBeInTheDocument();
    expect(within(calc).getByText('1 tucked card = 1 pt')).toBeInTheDocument();
    const bonus = within(calc).getByText('Bonus cards').closest('li')!;
    expect(within(bonus).getByText('Typed in by the players')).toBeInTheDocument();
    expect(within(bonus).getByText('p.9')).toBeInTheDocument();
    expect(within(calc).getByRole('group', { name: 'Live preview' })).toBeVisible();
  });

  it('previews two teams and gives the turn from the rules', () => {
    const sheet = review(all(TEAMS));
    open(sheet, 'Score Calculator');
    const calc = part(sheet, 'Score Calculator');
    expect(within(calc).getByRole('button', { name: 'Start' })).toBeVisible();
    expect(within(calc).getByText('A turn lasts 45 seconds')).toBeVisible();
  });

  it('has no preview or inputs for a game with no calculator, only why', () => {
    const sheet = review(all(NONE));
    open(sheet, 'Score Calculator');
    const calc = part(sheet, 'Score Calculator');
    expect(within(calc).getByText('A co-op: you win or lose together.')).toBeVisible();
    expect(within(calc).queryByRole('group', { name: 'Live preview' })).not.toBeInTheDocument();
    expect(within(calc).queryByRole('heading', { name: 'Inputs' })).not.toBeInTheDocument();
  });

  it('says a custom calculator is needed in its line and gives the reason and the Open issue link beneath', () => {
    const sheet = review(all(CUSTOM));
    const calc = part(sheet, 'Score Calculator');
    const line = within(calc).getByText('Needs a custom calculator');
    expect(line.closest('span.flex')!.firstElementChild).toHaveClass('text-text3');
    open(sheet, 'Score Calculator');
    expect(within(calc).getByText('Scores multiply per color.')).toBeVisible();
    const link = within(calc).getByRole('link', { name: 'Open issue' });
    expect(link.querySelectorAll('svg')).toHaveLength(2);
    expect(link.getAttribute('href')).toContain('Scores+multiply+per+color');
  });
});

describe('saying what happened', () => {
  it('counts the parts as they save, then says visitors see them', async () => {
    api.saveCard.mockImplementation((_id: string, kind: CardKind, body: string) =>
      Promise.resolve({
        ok: true,
        data: owner(kind, 'approved', body),
      }),
    );
    const sheet = review(all(BOARD));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    expect(await within(sheet).findByText('Saving 1 of 4…')).toBeVisible();
    await waitFor(() =>
      expect(
        within(sheet).getByText('Saved. Visitors now see Setup, Scoring Rules, Score Calculator, How to play.'),
      ).toBeVisible(),
    );
  });

  it('folds a part shut once it is approved', async () => {
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: true, data: owner('setup', 'approved', SETUP) });
    const sheet = review(all(BOARD));
    open(sheet, 'Setup');
    const header = within(part(sheet, 'Setup')).getByRole('button', { name: /^Setup/ });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve setup' }));
    await waitFor(() => expect(header).toHaveAttribute('aria-expanded', 'false'));
  });

  it('says only what was saved before a refusal, and the refusal', async () => {
    api.saveCard.mockReset();
    api.saveCard
      .mockResolvedValueOnce({ ok: true, data: owner('setup', 'approved', SETUP) })
      .mockResolvedValueOnce({ ok: false, error: 'Not saved: nope.' });
    const sheet = review(all(BOARD));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    expect(await within(sheet).findByText('Not saved: nope.')).toBeVisible();
    expect(within(sheet).queryByText(/Saved\. Visitors/)).not.toBeInTheDocument();
  });

  it('says nothing was saved when the first part is refused', async () => {
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: false, error: 'Not saved: no.' });
    const sheet = review(all(BOARD));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    expect(await within(sheet).findByText('Not saved: no.')).toBeVisible();
    expect(within(sheet).queryByText(/Saving|Saved/)).not.toBeInTheDocument();
  });
});

describe('the buttons', () => {
  it('shows no wait cursor on an Approve all that has nothing left to approve', () => {
    const sheet = review(all(BOARD, 'approved'));
    const approve = within(sheet).getByRole('button', { name: 'Approve all' });
    expect(approve).toBeDisabled();
    expect(approve).toHaveClass('disabled:cursor-default');
    expect(approve).not.toHaveClass('disabled:cursor-wait');
  });
});

describe('the rulebook quote under each line', () => {
  it('shows the words the server found, in italics, under a setup step and a scoring rule', () => {
    const sheet = review([owner('setup', 'draft', SETUP), owner('scoring', 'draft', SCORING)]);
    open(sheet, 'Setup');
    open(sheet, 'Scoring Rules');
    for (const name of ['Setup', 'Scoring Rules']) {
      const quote = within(part(sheet, name)).getByText(SRC.sources[0].quote);
      expect(quote.tagName).toBe('Q');
      expect(quote).toHaveClass('italic');
    }
  });
});

describe('a line that is the rulebook\u2019s own sentence', () => {
  const SAME = {
    counts: [2],
    levels: false,
    lines: [
      {
        id: 'a',
        text: ['Each player takes ', { n: '4' }, ' discs.'],
        counts: null,
        level: null,
        starts: false,
        sources: [{ book: 1, page: 3, quote: '\u201CEach player takes 4 discs.\u201D' }],
      },
    ],
  };
  it('says Direct quote instead of printing the sentence twice', () => {
    const sheet = review([owner('setup', 'draft', SAME)]);
    open(sheet, 'Setup');
    expect(within(part(sheet, 'Setup')).getByText('Direct quote')).toBeInTheDocument();
    expect(within(part(sheet, 'Setup')).queryByText(/\u201C/)).toBeNull();
  });
  it('prints the full sentence a paraphrase comes from', () => {
    const sheet = review([owner('scoring', 'draft', SCORING)]);
    open(sheet, 'Scoring Rules');
    expect(within(part(sheet, 'Scoring Rules')).queryByText('Direct quote')).toBeNull();
    expect(within(part(sheet, 'Scoring Rules')).getByText(SRC.sources[0].quote)).toBeInTheDocument();
  });
});

describe('Regenerate on a part\u2019s own row', () => {
  it('asks first, then drafts just that part again', () => {
    const onGenerate = vi.fn();
    review([owner('setup', 'draft', SETUP), owner('scoring', 'approved', SCORING)], [], 'azul-test', { onGenerate });
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate Setup' }));
    expect(onGenerate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(onGenerate).toHaveBeenCalledWith('setup');
  });
  it('is offered for a draft only, never for an approved part', () => {
    review([owner('setup', 'approved', SETUP), owner('scoring', 'draft', SCORING)]);
    expect(screen.queryByRole('button', { name: 'Regenerate Setup' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Regenerate Scoring Rules' })).toBeInTheDocument();
  });
});

describe('the pickers the parts have in the app', () => {
  const COUNTED = {
    counts: [2, 3],
    levels: true,
    lines: [
      { id: 'a', text: ['Everyone'], counts: null, level: null, starts: false, ...SRC },
      { id: 'b', text: ['Two only'], counts: [2], level: null, starts: false, ...SRC },
      { id: 'c', text: ['Three only'], counts: [3], level: null, starts: false, ...SRC },
      { id: 'd', text: ['Beginners'], counts: null, level: 'new', starts: false, ...SRC },
      { id: 'e', text: ['Veterans'], counts: null, level: 'experienced', starts: false, ...SRC },
    ],
  };

  it('picks the player count and the level for the setup lines', () => {
    const sheet = review([owner('setup', 'draft', COUNTED)]);
    open(sheet, 'Setup');
    const setup = part(sheet, 'Setup');
    expect(within(setup).getByText('Two only')).toBeVisible();
    expect(within(setup).queryByText('Three only')).not.toBeInTheDocument();
    expect(within(setup).getByText('Beginners')).toBeVisible();
    expect(within(setup).queryByText('Veterans')).not.toBeInTheDocument();
    fireEvent.click(within(setup).getByRole('button', { name: '3' }));
    fireEvent.click(within(setup).getByRole('button', { name: 'Experienced' }));
    expect(within(setup).getByText('Three only')).toBeVisible();
    expect(within(setup).queryByText('Two only')).not.toBeInTheDocument();
    expect(within(setup).getByText('Veterans')).toBeVisible();
    expect(within(setup).getByText('Everyone')).toBeVisible();
  });

  it('draws a number blue only where the picker changes it', () => {
    const body = {
      counts: [2, 3],
      levels: false,
      lines: [
        { id: 'a', text: ['Deal ', { n: '5' }, ' tiles.'], counts: null, level: null, starts: false, ...SRC },
        { id: 'b', text: ['Use ', { n: '5' }, ' displays.'], counts: [2], level: null, starts: false, ...SRC },
        { id: 'c', text: ['Use ', { n: '7' }, ' displays.'], counts: [3], level: null, starts: false, ...SRC },
      ],
    };
    const sheet = review([owner('setup', 'draft', body)]);
    open(sheet, 'Setup');
    const setup = part(sheet, 'Setup');
    expect(within(setup).getByText('5', { selector: 'b' })).toHaveClass('text-blue');
    expect(within(setup).getAllByText('5', { exact: false, selector: 'b' })).toHaveLength(1);
    expect(within(setup).getByText(/Deal 5 tiles/)).toBeVisible();
    fireEvent.click(within(setup).getByRole('button', { name: '3' }));
    expect(within(setup).getByText('7', { selector: 'b' })).toHaveClass('text-blue');
  });

  it('shows no count picker when no line is for some counts only', () => {
    const sheet = review([owner('setup', 'draft', { ...SETUP, counts: [2, 3] })]);
    open(sheet, 'Setup');
    expect(within(part(sheet, 'Setup')).queryByRole('group', { name: 'Players' })).not.toBeInTheDocument();
  });

  it('shows no picker for a setup that is the same at every count', () => {
    const sheet = review([owner('setup', 'draft', { ...SETUP, counts: [2] })]);
    open(sheet, 'Setup');
    expect(within(part(sheet, 'Setup')).queryByRole('group', { name: 'Players' })).not.toBeInTheDocument();
  });

  describe('the Scoring Rules for some counts', () => {
    const RULES = {
      rules: [
        { id: 'a', text: 'Everyone scores **2** per row.', counts: null, outcome: null, ...SRC },
        { id: 'b', text: 'Two players score **3** per row.', counts: [2], outcome: null, ...SRC },
        { id: 'c', text: 'Three or four score **1** per row.', counts: [3, 4], outcome: null, ...SRC },
      ],
    };
    const counted = (setup: object = SETUP) =>
      review([owner('setup', 'draft', setup), owner('scoring', 'draft', RULES)]);

    it('shows the count picker of the setup card and only the rules for the chosen count', () => {
      const sheet = counted({ ...SETUP, counts: [2, 3] });
      open(sheet, 'Scoring Rules');
      const rules = part(sheet, 'Scoring Rules');
      expect(within(rules).getByRole('group', { name: 'Players' })).toBeVisible();
      expect(within(rules).getByText(/Two players score/)).toBeVisible();
      expect(within(rules).queryByText(/Three or four/)).not.toBeInTheDocument();
      fireEvent.click(within(rules).getByRole('button', { name: '3' }));
      expect(within(rules).getByText(/Three or four/)).toBeVisible();
      expect(within(rules).queryByText(/Two players score/)).not.toBeInTheDocument();
      expect(within(rules).getByText(/Everyone scores/)).toBeVisible();
    });

    it('offers the counts of the rules as well as the setup card’s, sorted', () => {
      const sheet = counted({ ...SETUP, counts: [3] });
      open(sheet, 'Scoring Rules');
      const picker = within(part(sheet, 'Scoring Rules')).getByRole('group', { name: 'Players' });
      expect(
        within(picker)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['2', '3', '4']);
    });

    it('draws a number blue only in a rule for some counts', () => {
      const sheet = counted({ ...SETUP, counts: [2, 3] });
      open(sheet, 'Scoring Rules');
      const rules = part(sheet, 'Scoring Rules');
      expect(within(rules).getByText('3', { selector: 'b' })).toHaveClass('text-blue');
      expect(within(rules).getByText(/Everyone scores 2 per row\./)).toBeVisible();
      expect(within(rules).queryByText('2', { selector: 'b' })).not.toBeInTheDocument();
    });

    it('shows no picker when no rule is for some counts only', () => {
      const sheet = review([owner('scoring', 'draft', SCORING)]);
      open(sheet, 'Scoring Rules');
      expect(within(part(sheet, 'Scoring Rules')).queryByRole('group', { name: 'Players' })).not.toBeInTheDocument();
    });

    it('still offers the rules’ own counts with no setup card, from two when there are none', () => {
      const sheet = review([owner('scoring', 'draft', RULES)]);
      open(sheet, 'Scoring Rules');
      const rules = part(sheet, 'Scoring Rules');
      expect(within(rules).getByText(/Two players score/)).toBeVisible();
      expect(within(rules).getByRole('button', { name: '4' })).toBeVisible();
    });
  });

  it('has no players step in the Scoring Rules, which do not change with the players', () => {
    const sheet = review([owner('scoring', 'draft', SCORING)]);
    open(sheet, 'Scoring Rules');
    expect(within(part(sheet, 'Scoring Rules')).queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });
});

describe("the unseen copy of a row's pill, which keeps the words clear of it", () => {
  const unseen = (sheet: HTMLElement, name: string) =>
    [...part(sheet, name).querySelectorAll('button [aria-hidden="true"].invisible')].map((e) => ({
      text: e.textContent,
      tight: e.classList.contains('gap-1'),
      closer: e.classList.contains('-ml-1'),
    }));

  it('holds a draft row a copy of its Regenerate pill, and an approved row none', () => {
    const sheet = review([owner('setup', 'draft', SETUP), owner('scoring', 'approved', SCORING)]);
    // 4px into the row's gap, so the words come 8px from the pill
    expect(unseen(sheet, 'Setup')).toEqual([{ text: 'Regenerate', tight: true, closer: true }]);
    expect(unseen(sheet, 'Scoring Rules')).toEqual([]);
  });

  it('holds a row with no part a copy of its Generate pill, saying Drafting while that part is drafted', () => {
    const sheet = review([owner('setup', 'approved', SETUP)], [], 'azul-test', {
      generating: true,
      drafting: ['scoring'],
    });
    expect(unseen(sheet, 'Scoring Rules')).toEqual([{ text: 'Drafting…', tight: false, closer: true }]);
    expect(unseen(sheet, 'Score Calculator')).toEqual([{ text: 'Generate', tight: false, closer: true }]);
  });
});

describe('the cards of a game with a pad in code (#575)', () => {
  it('reads like any other draft, and can be approved', () => {
    const sheet = review([owner('setup', 'draft', SETUP)], [], 'azul');
    open(sheet, 'Setup');
    const setup = part(sheet, 'Setup');
    expect(within(setup).queryByText(/Written in code/)).toBeNull();
    expect(within(setup).getByRole('button', { name: 'Approve setup' })).toBeVisible();
  });

  it('has nothing to open with no card, and offers to generate one', () => {
    const sheet = review([], [], 'azul');
    expect(within(part(sheet, 'Setup')).getByRole('button', { name: /^Setup/ })).toBeDisabled();
    expect(within(part(sheet, 'Setup')).getByRole('button', { name: 'Generate Setup' })).toBeVisible();
  });

  it('says a pad in code leaves only the Score Calculator off it', () => {
    const sheet = review(
      [owner('scoring', 'approved', SCORING), owner('calculator', 'approved', SHEET)],
      [],
      'dominion',
    );
    expect(within(part(sheet, 'Scoring Rules')).queryByText(/not on the pad/)).toBeNull();
    expect(within(part(sheet, 'Score Calculator')).getByText('Approved · not on the pad')).toBeVisible();
  });

  it('keeps a Dominion setup card without its Kingdom step from being approved', () => {
    const sheet = review([owner('setup', 'draft', SETUP)], [], 'dominion');
    open(sheet, 'Setup');
    expect(within(part(sheet, 'Setup')).getByText(/would drop the Choose Kingdom cards button/)).toBeVisible();
    expect(within(part(sheet, 'Setup')).queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Approve all' })).toBeDisabled();
  });

  it('says nothing of a pad for a game with none in code', () => {
    const sheet = review([owner('scoring', 'approved', SCORING)], [], 'love-letter');
    expect(within(sheet).queryByText(/not on the pad/)).toBeNull();
    cleanup();
    const inside = review([owner('scoring', 'approved', SCORING)], [], 'card-deck', { part: 'hearts' });
    expect(within(inside).queryByText(/not on the pad/)).toBeNull();
  });

  it('says nothing of the pad for a draft, or for a card the page cannot read', () => {
    const sheet = review([owner('scoring', 'draft', SCORING)], [], 'dominion');
    expect(within(sheet).queryByText(/not on the pad/)).toBeNull();
    cleanup();
    const unread = review([owner('scoring', 'approved', '{"nope":1}')], [], 'dominion');
    expect(within(unread).queryByText(/not on the pad/)).toBeNull();
  });

  it('keeps the Kingdom note to a Dominion draft that lacks the step', () => {
    const other = review([owner('setup', 'draft', SETUP)], [], 'azul');
    open(other, 'Setup');
    expect(within(other).queryByText(/Choose Kingdom/)).toBeNull();
    cleanup();
    const approved = review([owner('setup', 'approved', SETUP)], [], 'dominion');
    open(approved, 'Setup');
    expect(within(approved).queryByText(/Choose Kingdom/)).toBeNull();
    cleanup();
    const unread = review([owner('setup', 'draft', '{"nope":1}')], [], 'dominion');
    expect(within(unread).queryByText(/Choose Kingdom/)).toBeNull();
  });

  it('asks before discarding a card visitors see', () => {
    const sheet = review([owner('setup', 'approved', SETUP)], [], 'azul');
    open(sheet, 'Setup');
    fireEvent.click(within(part(sheet, 'Setup')).getByRole('button', { name: 'Discard setup' }));
    expect(screen.getByText(/has to be generated again/i)).toBeVisible();
  });

  it('asks before discarding the rules of a pad in code too, which its rules page shows', () => {
    const sheet = review([owner('scoring', 'approved', SCORING)], [], 'dominion');
    open(sheet, 'Scoring Rules');
    fireEvent.click(within(part(sheet, 'Scoring Rules')).getByRole('button', { name: 'Discard rules' }));
    expect(screen.getByText(/Visitors stop seeing Scoring Rules/i)).toBeVisible();
  });

  it.each([
    ['dominion', 'Saved. Visitors now see Scoring Rules.'],
    ['azul-test', 'Saved. Visitors now see Scoring Rules.'],
  ])('says after approving the rules of %s what visitors now see', async (gameId, said) => {
    const draft = owner('scoring', 'draft', SCORING);
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: true, data: { ...draft, status: 'approved' } });
    const sheet = review([draft], [], gameId);
    open(sheet, 'Scoring Rules');
    fireEvent.click(within(part(sheet, 'Scoring Rules')).getByRole('button', { name: 'Approve rules' }));
    expect(await within(sheet).findByText(said)).toBeVisible();
  });

  it('says a pad in code keeps its own scoring after approving its calculator alone', async () => {
    const draft = owner('calculator', 'draft', SHEET);
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: true, data: { ...draft, status: 'approved' } });
    const sheet = review([draft], [], 'dominion');
    open(sheet, 'Score Calculator');
    fireEvent.click(within(part(sheet, 'Score Calculator')).getByRole('button', { name: /^Approve/ }));
    expect(await within(sheet).findByText('Saved. The pad keeps its own scoring.')).toBeVisible();
  });

  it('says visitors see How to play, which no pad in code holds back', async () => {
    const draft = owner('howto', 'draft', HOWTO);
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: true, data: { ...draft, status: 'approved' } });
    const sheet = review([draft], [], 'dominion');
    open(sheet, 'How to play');
    fireEvent.click(within(part(sheet, 'How to play')).getByRole('button', { name: /^Approve/ }));
    expect(await within(sheet).findByText('Saved. Visitors now see How to play.')).toBeVisible();
  });
});

describe('the How to play part', () => {
  it('says how many lines it holds, and opens to a heading for each section with its lines and pages', () => {
    const sheet = review(all(BOARD));
    expect(within(part(sheet, 'How to play')).getByText('Draft: 4 lines')).toBeInTheDocument();
    open(sheet, 'How to play');
    const card = part(sheet, 'How to play');
    expect(
      within(card)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(['Goal', 'A turn', 'First game']);
    expect(within(card).getByText('Take tiles from one factory.')).toBeInTheDocument();
    // Count lines show only for the picked count (blue); the owner's has no page.
    expect(within(card).getByText('Fill your rows first.')).toBeInTheDocument();
    expect(within(card).getByText('2', { selector: 'b' })).toHaveClass('text-blue');
    expect(within(card).getAllByText(/^p\./)).toHaveLength(3);
  });

  it('is edited as lines, each saying its section, and an added line joins the section above it', async () => {
    api.saveCard.mockResolvedValue({ ok: true, data: { kind: 'howto', status: 'draft', body: '{}' } });
    const sheet = review(all(BOARD));
    open(sheet, 'How to play');
    fireEvent.click(within(part(sheet, 'How to play')).getByRole('button', { name: /^Edit/ }));
    expect(within(part(sheet, 'How to play')).getAllByText('A turn').length).toBeGreaterThan(0);
    fireEvent.click(within(part(sheet, 'How to play')).getByRole('button', { name: /^Add/ }));
    const boxes = within(part(sheet, 'How to play')).getAllByRole('textbox');
    fireEvent.change(boxes.at(-1)!, { target: { value: 'Pass the first-player token.' } });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(api.saveCard).toHaveBeenCalled());
    const saved = JSON.parse(api.saveCard.mock.calls[0][2] as string) as {
      lines: { id: string; section: string; text: string; sources: unknown[] }[];
    };
    expect(saved.lines.at(-1)).toMatchObject({
      id: 'h5',
      section: 'first',
      text: 'Pass the first-player token.',
      sources: [],
    });
  });
});

describe('the How to play preview, by count', () => {
  const line = (id: string, text: string, counts: number[] | null, over: object = {}) => ({
    id,
    section: 'turn',
    text,
    counts,
    level: null,
    ...SRC,
    ...over,
  });
  const preview = (lines: object[], setup: object = SETUP) => {
    const sheet = review([owner('setup', 'approved', setup), owner('howto', 'draft', { lines })]);
    open(sheet, 'How to play');
    return part(sheet, 'How to play');
  };

  it('offers every count, setup and line alike, once and in order', () => {
    const card = preview([
      line('a', 'Plain **x** line.', null),
      line('b', 'For **10**.', [10, 4]),
      line('c', 'For **3**.', [3]),
    ]);
    const picker = within(card).getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '3', '4', '10']);
    expect(within(picker).getAllByRole('button')[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the lines for the count picked and every line for all counts', () => {
    const card = preview([
      line('a', 'Everyone draws.', null),
      line('b', 'Two use **2** cards.', [2]),
      line('c', 'Four use **4**.', [4]),
    ]);
    expect(within(card).getByText('Everyone draws.')).toBeInTheDocument();
    expect(within(card).getByText('2', { selector: 'b' })).toBeInTheDocument();
    expect(within(card).queryByText('Four use', { exact: false })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: '4' }));
    expect(within(card).getByText('Four use', { exact: false })).toBeInTheDocument();
    expect(within(card).queryByText('Two use', { exact: false })).toBeNull();
    expect(within(card).getByText('Everyone draws.')).toBeInTheDocument();
  });

  it('has no picker, and no blue, when no line is for some counts only', () => {
    const card = preview([line('a', 'Keep **3** cards.', null)]);
    expect(within(card).queryByRole('group', { name: 'Players' })).toBeNull();
    expect(within(card).getByText('Keep 3 cards.')).toBeInTheDocument();
    expect(card.querySelector('b')).toBeNull();
  });

  it('says a quote that is the whole line is a direct quote, and shows a longer one', () => {
    const card = preview([
      line('a', 'Complete a horizontal row', null, {
        sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row' }],
      }),
      line('b', 'Finish a row', null, {
        sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row to score.' }],
      }),
      line('c', 'Owner line', null, { sources: [] }),
    ]);
    expect(within(card).getAllByText('Direct quote')).toHaveLength(1);
    expect(within(card).getByText('Complete a horizontal row to score.')).toBeInTheDocument();
    expect(card.querySelectorAll('q')).toHaveLength(1);
  });
});

describe('a part with no card', () => {
  const without = [
    owner('setup', 'approved', SETUP),
    owner('scoring', 'approved', SCORING),
    owner('howto', 'approved', HOWTO),
  ];

  it('offers Generate for just that part, and nowhere else', () => {
    const onGenerate = vi.fn();
    const sheet = review(without, [], 'azul-test', { onGenerate });
    expect(within(sheet).getAllByRole('button', { name: /^Generate/ })).toHaveLength(1);
    fireEvent.click(within(part(sheet, 'Score Calculator')).getByRole('button', { name: 'Generate Score Calculator' }));
    expect(onGenerate).toHaveBeenCalledWith('calculator');
  });

  it('is disabled and says Drafting while Claude writes', () => {
    const sheet = review(without, [], 'azul-test', { generating: true, drafting: ['calculator'] });
    const button = within(sheet).getByRole('button', { name: 'Generate Score Calculator' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Drafting…');
  });

  it('locks Approve, Discard and the pinned buttons while Claude drafts', () => {
    const sheet = review(without, [], 'azul-test', { generating: true, drafting: ['calculator'] });
    for (const name of [/^Discard all/, /^Approve all/])
      expect(within(sheet).getByRole('button', { name })).toBeDisabled();
  });

  it('says Drafting only on the row being drafted', () => {
    const sheet = review(without, [], 'azul-test', { generating: true, drafting: ['setup'] });
    const button = within(sheet).getByRole('button', { name: 'Generate Score Calculator' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(/^Generate$/);
  });
});
