import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

// Review sheet (#517) edge cases: sourceless lines, what actions clear or keep, editing buttons.

const SRC = { sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row' }] };
const NO_SRC = { sources: [] };
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [
    { id: 's1', text: ['Deal ', { n: '5' }, ' tiles.'], counts: null, level: null, starts: false, ...SRC },
    { id: 's2', text: ['Shuffle the bag.'], counts: null, level: null, starts: false, ...SRC },
  ],
};
const SCORING = {
  rules: [
    { id: 'r1', text: 'A row is **2** points', counts: null, outcome: null, ...SRC },
    { id: 'r2', text: 'The game ends with a full row.', counts: null, outcome: 'win', ...SRC },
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

const owner = (kind: CardKind, status: 'draft' | 'approved', body: object | string): OwnerCard => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { kind, status, body: text, card: readCard(kind, text), tooLong: [] };
};
const drafts = (calculator: object = BOARD) => [
  owner('setup', 'draft', SETUP),
  owner('scoring', 'draft', SCORING),
  owner('calculator', 'draft', calculator),
];

const onChange = vi.fn();
const onClose = vi.fn();
const onGenerate = vi.fn();

function sheetOf(cards: OwnerCard[]) {
  return (
    <MemoryRouter>
      <ReviewCardsSheet
        gameId="azul-test"
        name="Azul"
        cards={cards}
        unsourced={[]}
        generating={false}
        drafting={[]}
        onGenerate={onGenerate}
        onChange={onChange}
        onClose={onClose}
      />
    </MemoryRouter>
  );
}
function review(cards: OwnerCard[]) {
  const view = render(sheetOf(cards));
  return {
    dialog: screen.getByRole('dialog', { name: 'Review cards for Azul' }),
    rerender: (next: OwnerCard[]) => view.rerender(sheetOf(next)),
  };
}
const part = (sheet: HTMLElement, name: string) => within(sheet).getByRole('region', { name });
const unfold = (sheet: HTMLElement, name: string) =>
  fireEvent.click(within(part(sheet, name)).getByRole('button', { name: (label: string) => label.startsWith(name) }));
const edit = (what: 'setup' | 'rules' = 'setup') =>
  fireEvent.click(screen.getByRole('button', { name: `Edit ${what}`, hidden: true }));
const type = (name: string, text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value: text } });
const refused = (error: string) => ({ ok: false, error });

beforeEach(() => {
  api.saveCard.mockReset();
  api.discardCard.mockReset();
  onChange.mockReset();
  onClose.mockReset();
  onGenerate.mockReset();
});
afterEach(cleanup);

describe('a line with no source', () => {
  it('shows a setup step with no page and no quote as its words alone, beside one that has both', () => {
    const { dialog } = review([
      owner('setup', 'draft', {
        counts: [2],
        levels: false,
        lines: [
          { id: 'a', text: ['Unsourced step.'], counts: null, level: null, starts: false, ...NO_SRC },
          {
            id: 'b',
            text: ['Sourced step.'],
            counts: null,
            level: null,
            starts: false,
            sources: [{ book: 1, page: 3, quote: 'Complete a horizontal row' }],
          },
        ],
      }),
    ]);
    unfold(dialog, 'Setup');
    const [bare, sourced] = within(part(dialog, 'Setup')).getAllByRole('listitem');
    expect(bare).toHaveTextContent(/^Unsourced step\.$/);
    expect(within(bare!).queryByText(/^p\./)).toBeNull();
    expect(bare!.querySelector('q')).toBeNull();
    expect(within(sourced!).getByText('p.3')).toBeInTheDocument();
    expect(within(sourced!).getByText(SRC.sources[0]!.quote)).toBeInTheDocument();
  });

  it('shows a rule with no page and no quote as its words alone, beside one that has both', () => {
    const { dialog } = review([
      owner('scoring', 'draft', {
        rules: [
          { id: 'a', text: 'Unsourced rule.', counts: null, outcome: null, ...NO_SRC },
          {
            id: 'b',
            text: 'Sourced rule.',
            counts: null,
            outcome: null,
            sources: [{ book: 1, page: 4, quote: 'Complete a horizontal row' }],
          },
        ],
      }),
    ]);
    unfold(dialog, 'Scoring Rules');
    const [bare, sourced] = within(part(dialog, 'Scoring Rules')).getAllByRole('listitem');
    expect(bare).toHaveTextContent(/^Unsourced rule\.$/);
    expect(within(bare!).queryByText(/^p\./)).toBeNull();
    expect(bare!.querySelector('q')).toBeNull();
    expect(within(sourced!).getByText('p.4')).toBeInTheDocument();
    expect(within(sourced!).getByText(SRC.sources[0]!.quote)).toBeInTheDocument();
  });

  it('puts a note under a calculator input only where it has one', () => {
    const { dialog } = review(drafts());
    unfold(dialog, 'Score Calculator');
    const items = within(part(dialog, 'Score Calculator')).getAllByRole('listitem');
    const ends = items.find((li) => li.textContent?.startsWith('Ends at 15'))!;
    const players = items.find((li) => li.textContent?.startsWith('Number of players'))!;
    expect(ends.querySelector('span.block')).toBeNull();
    expect(players.querySelector('span.block')).toHaveTextContent(/^Chosen by the players/);
  });
});

describe('a calculator that does not fit', () => {
  const CUSTOM = { type: 'needs-custom', reason: 'Scores multiply per color.', ...SRC };
  const NONE = { type: 'none', why: 'A co-op: you win or lose together.', sources: [] };

  it('says a new one has to be built, for a custom need only', () => {
    const { dialog } = review(drafts(CUSTOM));
    unfold(dialog, 'Score Calculator');
    expect(within(dialog).getByText(/None of the calculators here .* a new one has to be built/)).toBeVisible();
    cleanup();
    const none = review(drafts(NONE));
    unfold(none.dialog, 'Score Calculator');
    expect(within(none.dialog).getByText('A co-op: you win or lose together.')).toBeVisible();
    expect(within(none.dialog).queryByText(/a new one has to be built/)).toBeNull();
  });

  it('puts the rulebook page in the prefilled issue, and opens it with no page when the card has none', () => {
    const { dialog } = review(drafts(CUSTOM));
    unfold(dialog, 'Score Calculator');
    const link = within(dialog).getByRole('link', { name: /Open issue/ });
    expect(new URL(link.getAttribute('href')!).searchParams.get('body')).toContain('on page 6');
    cleanup();
    const bare = review(drafts({ ...CUSTOM, sources: [] }));
    unfold(bare.dialog, 'Score Calculator');
    const noPage = within(bare.dialog).getByRole('link', { name: /Open issue/ });
    expect(new URL(noPage.getAttribute('href')!).searchParams.get('body')).toContain('No generic calculator fits');
  });
});

describe('what a part offers', () => {
  it('gives a readable calculator one Discard and no Edit, and discards it', async () => {
    api.discardCard.mockResolvedValue({ ok: true });
    const { dialog } = review(drafts());
    unfold(dialog, 'Score Calculator');
    const calculator = part(dialog, 'Score Calculator');
    expect(within(calculator).queryByRole('button', { name: /^Edit/ })).toBeNull();
    const discard = within(calculator).getByRole('button', { name: 'Discard calculator' });
    expect(discard).toHaveTextContent(/^Discard$/);
    fireEvent.click(discard);
    await waitFor(() => expect(api.discardCard).toHaveBeenCalledWith('azul-test', 'calculator', ''));
  });

  it('gives a part the page cannot read a Discard that discards it, and no Regenerate or Edit', async () => {
    api.discardCard.mockResolvedValue({ ok: true });
    const { dialog } = review([owner('setup', 'draft', 'not json')]);
    expect(within(dialog).queryByRole('button', { name: /^Regenerate/ })).toBeNull();
    unfold(dialog, 'Setup');
    expect(within(part(dialog, 'Setup')).queryByRole('button', { name: /^Edit/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard setup' }));
    await waitFor(() => expect(api.discardCard).toHaveBeenCalledWith('azul-test', 'setup', ''));
  });

  it('keeps a part open when approving it is refused', async () => {
    api.saveCard.mockResolvedValue(refused('Not saved: no.'));
    const { dialog } = review(drafts());
    unfold(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve setup' }));
    await within(dialog).findByText('Not saved: no.');
    expect(within(part(dialog, 'Setup')).getByRole('button', { name: /^Setup/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});

describe('while a part is edited', () => {
  it('takes its Discard, Edit and Approve away, and ends when its header folds it', () => {
    const { dialog } = review(drafts());
    unfold(dialog, 'Setup');
    edit();
    const setup = part(dialog, 'Setup');
    for (const name of ['Discard setup', 'Edit setup', 'Approve setup'])
      expect(within(setup).queryByRole('button', { name, hidden: true })).toBeNull();
    expect(within(part(dialog, 'Scoring Rules')).getByRole('button', { name: /^Scoring Rules/ })).toBeEnabled();
    fireEvent.click(within(setup).getByRole('button', { name: /^Setup/ }));
    expect(within(setup).getByRole('button', { name: /^Setup/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('keeps the edit when only another part is opened, then folded back', () => {
    const { dialog } = review(drafts());
    unfold(dialog, 'Setup');
    edit();
    unfold(dialog, 'Scoring Rules');
    unfold(dialog, 'Setup');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('clears an earlier refusal when Edit starts', async () => {
    api.saveCard.mockResolvedValue(refused('Not saved: no.'));
    const { dialog } = review(drafts());
    unfold(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve setup' }));
    await within(dialog).findByText('Not saved: no.');
    edit();
    expect(within(dialog).queryByText('Not saved: no.')).toBeNull();
  });

  it('clears what an earlier approval said when Edit starts', async () => {
    api.saveCard.mockResolvedValue({ ok: true, data: owner('setup', 'approved', SETUP) });
    const { dialog } = review(drafts());
    unfold(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve setup' }));
    await within(dialog).findByText('Saved. Visitors now see Setup.');
    unfold(dialog, 'Scoring Rules');
    edit('rules');
    expect(within(dialog).queryByText(/^Saved/)).toBeNull();
  });

  it('asks before Edit moves to another part, by what would be lost, and goes there on yes', () => {
    const { dialog } = review(drafts());
    edit();
    type('Step 1', 'Deal {6} tiles.');
    edit('rules');
    const ask = screen.getByRole('dialog', { name: 'Discard your edits?' });
    expect(within(ask).getByText('Your changes to Setup are not saved yet.')).toBeVisible();
    const yes = within(ask).getByRole('button', { name: 'Discard edits' });
    expect(yes).toHaveClass('text-danger-fg');
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Deal {6} tiles.');
    fireEvent.click(yes);
    expect(screen.queryByRole('textbox', { name: 'Step 1' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toBeVisible();
    expect(dialog).toBeInTheDocument();
  });

  it('moves Edit to another part with no question when nothing was changed', () => {
    review(drafts());
    edit();
    edit('rules');
    expect(screen.queryByRole('dialog', { name: 'Discard your edits?' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toBeVisible();
  });

  it('asks Regenerate alone, with no edits to lose, once the edits were cancelled', () => {
    const { dialog } = review(drafts());
    edit();
    type('Step 1', 'Deal {6} tiles.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Regenerate Setup' }));
    expect(screen.queryByRole('dialog', { name: 'Discard your edits?' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Regenerate Setup?' })).toBeVisible();
  });

  it('shows the Discard edits button red when closing the sheet asks, and closes on yes', () => {
    review(drafts());
    edit();
    type('Step 1', 'Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Close Review cards' }));
    const yes = screen.getByRole('button', { name: 'Discard edits' });
    expect(yes).toHaveClass('text-danger-fg');
    fireEvent.click(yes);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes at once outside edit mode, and after the edits were cancelled', () => {
    review(drafts());
    edit();
    type('Step 1', 'Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Review cards' }));
    expect(screen.queryByRole('dialog', { name: 'Discard your edits?' })).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('puts no focus on a line added in an earlier edit when the part is edited again', async () => {
    const more = {
      rules: [...SCORING.rules, { id: 'r3', text: 'A coin is **1** point.', counts: null, outcome: null, ...NO_SRC }],
    };
    const { rerender } = review(drafts());
    unfold(screen.getByRole('dialog', { name: 'Review cards for Azul' }), 'Scoring Rules');
    edit('rules');
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByRole('textbox', { name: 'Rule 3' })).toHaveFocus();
    type('Rule 3', 'A coin is **1** point.');
    api.saveCard.mockResolvedValue({ ok: true, data: owner('scoring', 'draft', more) });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    rerender([owner('setup', 'draft', SETUP), owner('scoring', 'draft', more), owner('calculator', 'draft', BOARD)]);
    edit('rules');
    expect(screen.getByRole('textbox', { name: 'Rule 3' })).not.toHaveFocus();
  });
});

describe('saving edits', () => {
  const cards = drafts();
  const saved = owner('setup', 'draft', {
    ...SETUP,
    lines: [{ ...SETUP.lines[0]!, text: ['Deal ', { n: '6' }, ' tiles.'] }, SETUP.lines[1]],
  });

  it('hands back every part, with only the one saved replaced', async () => {
    api.saveCard.mockResolvedValue({ ok: true, data: saved });
    review(cards);
    edit();
    type('Step 1', 'Deal {6} tiles.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([saved, cards[1], cards[2]]));
  });

  it('keeps a part whose save returned nothing as it was, and says it saved', async () => {
    api.saveCard.mockResolvedValue({ ok: true });
    const { dialog } = review(cards);
    edit();
    type('Step 1', 'Deal {6} tiles.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(cards));
    expect(within(dialog).getByText('Saved Setup.')).toBeVisible();
  });

  it('counts the save while it runs, locks the buttons, and opens them after a refusal', async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.saveCard.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const { dialog } = review(cards);
    edit();
    type('Step 1', 'See www.example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Saving 1 of 1…')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    finish(refused('Step 1 has a link'));
    expect(await within(dialog).findByText('Step 1 has a link')).toBeVisible();
    expect(within(dialog).queryByText(/Saving|Saved/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('See www.example.com');
  });

  it('clears the earlier refusal when it tries again', async () => {
    const { dialog } = review(cards);
    edit();
    type('Step 1', 'See www.example.com');
    api.saveCard.mockResolvedValueOnce(refused('Step 1 has a link'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await within(dialog).findByText('Step 1 has a link');
    api.saveCard.mockImplementation(() => new Promise(() => undefined));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await within(dialog).findByText('Saving 1 of 1…');
    expect(within(dialog).queryByText('Step 1 has a link')).toBeNull();
  });
});

describe('discarding an approved part', () => {
  it('asks with a red Discard button', () => {
    const { dialog } = review([owner('setup', 'approved', SETUP)]);
    unfold(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard setup' }));
    const ask = screen.getByRole('dialog', { name: 'Discard Setup?' });
    expect(within(ask).getByRole('button', { name: 'Discard' })).toHaveClass('text-danger-fg');
  });
});
