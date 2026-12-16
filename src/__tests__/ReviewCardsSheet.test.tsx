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

const SRC = { book: 1, page: 6, quote: 'Complete a horizontal row' };
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [{ id: 'a', text: ['Deal ', { n: '5' }, ' tiles.'], counts: null, level: null, starts: false, ...SRC }],
};
const SCORING = { rules: [{ id: 'r', text: 'A row is **2** points', end: false, ...SRC }] };
const BOARD = {
  type: 'scoreboard',
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: SRC,
};
const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'eggs', label: 'Eggs', rate: { count: 1, points: 1 }, ...SRC, page: 8 },
    { id: 'tuck', label: 'Tucked cards', rate: { count: 1, points: 1 }, ...SRC, page: 8 },
    { id: 'bonus', label: 'Bonus cards', rate: null, ...SRC, page: 9 },
  ],
};
const TEAMS = { type: 'teams', target: null, turnSeconds: 45, source: SRC };
const NONE = { type: 'none', why: 'A co-op: you win or lose together.', source: null };
const CUSTOM = { type: 'needs-custom', reason: 'Scores multiply per color.', source: SRC };

const owner = (kind: CardKind, status: 'draft' | 'approved', body: object | string): OwnerCard => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { kind, status, body: text, card: readCard(kind, text) };
};
const all = (calculator: object, status: 'draft' | 'approved' = 'draft') => [
  owner('setup', status, SETUP),
  owner('scoring', status, SCORING),
  owner('calculator', status, calculator),
];

function review(
  cards: OwnerCard[],
  unsourced: { kind: string; text: string; reason: string }[] = [],
  gameId = 'azul-test',
  extra: { generating?: boolean; onGenerate?: (kind: string) => void } = {},
) {
  render(
    <MemoryRouter>
      <ReviewCardsSheet
        gameId={gameId}
        name="Azul"
        cards={cards}
        unsourced={unsourced}
        generating={extra.generating ?? false}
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
  fireEvent.click(within(part(sheet, name)).getByRole('button', { name: new RegExp(`^${name}`) }));

describe('what each part says under its name', () => {
  it('says the setup and the rules were written, with every quote found', () => {
    const sheet = review(all(BOARD));
    expect(within(part(sheet, 'Setup')).getByText('Draft: 1 step, all quotes found')).toBeInTheDocument();
    expect(within(part(sheet, 'Scoring Rules')).getByText('Draft: 1 rule, all quotes found')).toBeInTheDocument();
    expect(
      within(part(sheet, 'Score Calculator')).getByText('Draft: Scoreboard, a total over rounds'),
    ).toBeInTheDocument();
  });

  it('marks a draft amber with a dot', () => {
    const sheet = review(all(BOARD));
    const draft = within(part(sheet, 'Setup')).getByText('Draft: 1 step, all quotes found').closest('span.flex')!;
    expect(draft).toHaveClass('text-warn-fg');
    expect(draft.firstElementChild).toHaveClass('bg-warn-fg', 'rounded-full');
  });

  it('marks an approved part green with a check', () => {
    const done = review(all(BOARD, 'approved'));
    const approved = within(part(done, 'Score Calculator'))
      .getByText('Approved: Scoreboard, a total over rounds')
      .closest('span.flex')!;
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
    expect(within(part(sheet, 'Setup')).getByText('Draft: 1 step, all quotes found')).toBeInTheDocument();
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
    const line = within(part(sheet, 'Setup')).getByText('Approved: 1 step, all quotes found');
    expect(line.closest('span.flex')).toHaveClass('text-ok-fg');
    expect(
      within(part(sheet, 'Score Calculator')).getByText('Approved: Scoreboard, a total over rounds'),
    ).toBeVisible();
  });
});

describe('the line over the parts', () => {
  it('has the amber dot before the draft line', () => {
    const sheet = review(all(BOARD));
    const intro = within(sheet).getByText('Draft. Only you see it until you approve.');
    expect(intro.firstElementChild).toHaveClass('bg-warn-fg', 'rounded-full');
    expect(intro).toHaveClass('flex', 'items-center');
  });

  it('has no dot once everything is approved', () => {
    const sheet = review(all(BOARD, 'approved'));
    const intro = within(sheet).getByText('Approved. Visitors see these.');
    expect(intro.querySelector('[aria-hidden]')).toBeNull();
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
    expect(within(item).getByText(SRC.quote).tagName).toBe('Q');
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
    api.saveCard.mockImplementation(async (_id: string, kind: CardKind, body: string) => ({
      ok: true,
      data: owner(kind, 'approved', body),
    }));
    const sheet = review(all(BOARD));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    expect(await within(sheet).findByText('Saving 1 of 3…')).toBeVisible();
    await waitFor(() =>
      expect(within(sheet).getByText('Saved. Visitors now see Setup, Scoring Rules, Score Calculator.')).toBeVisible(),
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
      const quote = within(part(sheet, name)).getByText(SRC.quote);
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
        book: 1,
        page: 3,
        quote: '\u201CEach player takes 4 discs.\u201D',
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
    expect(within(part(sheet, 'Scoring Rules')).getByText(SRC.quote)).toBeInTheDocument();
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
        { id: 'a', text: 'Everyone scores **2** per row.', counts: null, end: false, ...SRC },
        { id: 'b', text: 'Two players score **3** per row.', counts: [2], end: false, ...SRC },
        { id: 'c', text: 'Three or four score **1** per row.', counts: [3, 4], end: false, ...SRC },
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

describe('a part the game already has in code', () => {
  it('shows the code setup read-only, with no draft to go with it', () => {
    const sheet = review([], [], 'azul');
    expect(within(part(sheet, 'Setup')).getByText('Written in code')).toBeInTheDocument();
    open(sheet, 'Setup');
    expect(within(sheet).getByText('Written in code. This is what visitors see.')).toBeInTheDocument();
    expect(within(part(sheet, 'Setup')).getAllByRole('listitem').length).toBeGreaterThan(3);
    expect(within(part(sheet, 'Setup')).queryByRole('button', { name: /Approve/ })).toBeNull();
  });

  it('lets the code setup be read for each player count, and says the draft below it is not shown', () => {
    const sheet = review([owner('setup', 'draft', SETUP)], [], 'azul');
    open(sheet, 'Setup');
    const setup = part(sheet, 'Setup');
    const lines = () =>
      within(setup)
        .getAllByRole('listitem')
        .map((li) => li.textContent);
    const first = lines();
    const picker = within(setup).getAllByRole('group', { name: 'Players' })[0]!;
    fireEvent.click(within(picker).getAllByRole('button').at(-1)!);
    expect(lines()).not.toEqual(first);
    expect(within(setup).getByText('The generated draft below is not shown to visitors.')).toBeVisible();
  });

  it('links a code pad, and keeps a draft below it that cannot be approved', () => {
    const sheet = review([owner('scoring', 'draft', SCORING)], [], 'love-letter');
    open(sheet, 'Scoring Rules');
    const rules = part(sheet, 'Scoring Rules');
    expect(within(rules).getByRole('link', { name: 'Open the live pad' })).toHaveAttribute(
      'href',
      '/score/love-letter',
    );
    expect(within(rules).getByText(/already has its Scoring Rules written in code/)).toBeInTheDocument();
  });

  it('leaves a part with no code and no card closed and empty', () => {
    const sheet = review([owner('setup', 'draft', SETUP)], [], 'azul-test');
    expect(within(part(sheet, 'Scoring Rules')).getByRole('button', { name: /^Scoring Rules/ })).toBeDisabled();
  });
});

describe('a part with no card', () => {
  const without = [owner('setup', 'approved', SETUP), owner('scoring', 'approved', SCORING)];

  it('offers Generate for just that part, and nowhere else', () => {
    const onGenerate = vi.fn();
    const sheet = review(without, [], 'azul-test', { onGenerate });
    expect(within(sheet).getAllByRole('button', { name: /^Generate/ })).toHaveLength(1);
    fireEvent.click(within(part(sheet, 'Score Calculator')).getByRole('button', { name: 'Generate Score Calculator' }));
    expect(onGenerate).toHaveBeenCalledWith('calculator');
  });

  it('is disabled and says Drafting while Claude writes', () => {
    const sheet = review(without, [], 'azul-test', { generating: true });
    const button = within(sheet).getByRole('button', { name: 'Generate Score Calculator' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Drafting…');
  });
});
