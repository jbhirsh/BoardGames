import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ReviewCardsSheet from '../components/ReviewCardsSheet';
import type { OwnerCard } from '../client/gameCardsApi';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { swipeAway } from './helpers/swipeAway';
import { readCard, type CardKind } from '../data/gameCards';

const api = vi.hoisted(() => ({ saveCard: vi.fn(), discardCard: vi.fn() }));
vi.mock('../client/gameCardsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../client/gameCardsApi')>()),
  saveCard: api.saveCard,
  discardCard: api.discardCard,
}));

// The review sheet's edit mode (#517): change, add, delete and reorder the setup steps and the rules, then save.

const SRC = { sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row' }] };
const SETUP = {
  counts: [2, 3],
  levels: false,
  lines: [
    { id: 's1', text: ['Deal ', { n: '5' }, ' tiles.'], counts: [2], level: null, starts: false, ...SRC },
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
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
};

const owner = (kind: CardKind, status: 'draft' | 'approved', body: object): OwnerCard => ({
  kind,
  status,
  body: JSON.stringify(body),
  card: readCard(kind, JSON.stringify(body)),
  tooLong: [],
});
/** The card the first save sent. */
const sent = () => JSON.parse(String(api.saveCard.mock.calls[0]![2])) as { lines: object[]; rules: { id: string }[] };
const onChange = vi.fn();
const onClose = vi.fn();
const onGenerate = vi.fn();

function review(
  setup: 'draft' | 'approved' = 'draft',
  cards: OwnerCard[] = [
    owner('setup', setup, SETUP),
    owner('scoring', 'draft', SCORING),
    owner('calculator', 'draft', BOARD),
  ],
) {
  render(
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
    </MemoryRouter>,
  );
  return screen.getByRole('dialog', { name: 'Review cards for Azul' });
}
const part = (sheet: HTMLElement, name: string) => within(sheet).getByRole('region', { name });
const unfold = (sheet: HTMLElement, name: string) =>
  fireEvent.click(within(part(sheet, name)).getByRole('button', { name: (label: string) => label.startsWith(name) }));
const edit = (kind = 'Setup') => {
  if (kind === 'Setup') fireEvent.click(screen.getByLabelText('Edit setup'));
  else fireEvent.click(screen.getByLabelText('Edit rules'));
};
const type = (name: string, text: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value: text } });
const saved = (kind: CardKind, body: object) => ({ ok: true, data: owner(kind, 'draft', body) });

beforeEach(() => {
  api.saveCard.mockReset();
  onChange.mockReset();
  onClose.mockReset();
  onGenerate.mockReset();
});
afterEach(cleanup);

describe('a swipe on the review', () => {
  const sheetBox = () => screen.getByRole('dialog', { name: /^Review cards/ });

  beforeEach(() => stubMatchMedia(true));
  afterEach(() => vi.unstubAllGlobals());

  it('leaves a sheet with nothing changed where the slide put it, and closes it', () => {
    review();
    const box = sheetBox();
    swipeAway(box);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(box.style.transform).toBe('translateY(110%)');
  });

  it('brings the sheet back when there are edits to ask about', () => {
    review();
    edit();
    type('Step 1', 'Deal {6} tiles.');
    swipeAway(sheetBox());
    expect(screen.getByRole('dialog', { name: 'Discard your edits?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLElement>('[role="dialog"]')!.style.transform).toBe('');
  });
});

describe('folding the part being edited', () => {
  const header = () => screen.getByRole('button', { name: /^Setup/ });

  it('asks first where lines changed, keeping the edit on Cancel and ending it on Discard', () => {
    review();
    edit();
    type('Step 1', 'Deal {6} tiles.');
    fireEvent.click(header());
    const ask = () => screen.getByRole('dialog', { name: 'Discard your edits?' });
    fireEvent.click(within(ask()).getByRole('button', { name: 'Cancel' }));
    expect(header()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(header());
    fireEvent.click(within(ask()).getByRole('button', { name: 'Discard edits' }));
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});

describe('edit mode', () => {
  it('turns the lines into text areas, and Cancel with nothing changed saves nothing', () => {
    const sheet = review();
    unfold(sheet, 'Setup');
    expect(screen.queryByRole('textbox')).toBeNull();
    edit();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Deal {5} tiles.');
    const players = screen.getByRole('group', { name: 'Players for Step 1' });
    expect(within(players).getByRole('button', { name: '2 players' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.saveCard).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('offers a step the counts of the setup and of every rule, once each and in order', () => {
    const scoring = {
      rules: [
        { id: 'r1', text: 'A row is **2** points', counts: [5, 3], outcome: null, ...SRC },
        { id: 'r2', text: 'A column is **7** points', counts: null, outcome: null, ...SRC },
        { id: 'r3', text: 'The game ends with a full row.', counts: [4], outcome: 'win', ...SRC },
      ],
    };
    review('draft', [owner('setup', 'draft', SETUP), owner('scoring', 'draft', scoring)]);
    edit();
    const players = screen.getByRole('group', { name: 'Players for Step 1' });
    expect(
      within(players)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual(['2 players', '3 players', '4 players', '5 players']);
  });

  it('offers only the setup’s counts when the game has no scoring rules written', () => {
    review('draft', [owner('setup', 'draft', SETUP)]);
    edit();
    const players = screen.getByRole('group', { name: 'Players for Step 1' });
    expect(within(players).getAllByRole('button')).toHaveLength(2);
  });

  it('opens the part being edited, and gives the calculator no Edit', () => {
    review();
    expect(screen.queryByRole('button', { name: /^Edit calculator/ })).toBeNull();
    edit();
    expect(screen.getByRole('textbox', { name: 'Step 2' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Rule 1' })).toBeNull();
  });

  it('saves an edited step with its source kept, as the draft it was', async () => {
    const sheet = review();
    edit();
    type('Step 1', 'Deal {6} tiles.');
    api.saveCard.mockResolvedValue(saved('setup', SETUP));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveCard).toHaveBeenCalledTimes(1));
    expect(api.saveCard).toHaveBeenCalledWith('azul-test', 'setup', expect.any(String), false, '');
    expect(sent().lines[0]).toEqual({ ...SETUP.lines[0], text: ['Deal ', { n: '6' }, ' tiles.'] });
    await waitFor(() => expect(within(sheet).getByText('Saved Setup.')).toBeInTheDocument());
    expect(onChange).toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('moves Edit to another part, and lets Regenerate ask, while one part is being edited', () => {
    const sheet = review();
    edit();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toBeVisible();
    edit('Scoring Rules');
    expect(screen.queryByRole('textbox', { name: 'Step 1' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toBeVisible();
    const regenerate = within(sheet).getByRole('button', { name: 'Regenerate Setup' });
    expect(regenerate).toBeEnabled();
    fireEvent.click(regenerate);
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(onGenerate).toHaveBeenCalledWith('setup');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps the edits when the Regenerate question is answered No', () => {
    const sheet = review();
    edit();
    type('Step 1', 'Deal {6} tiles.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Regenerate Setup' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: /^Discard your edits/ })).getByRole('button', { name: 'Cancel' }),
    );
    expect(onGenerate).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Deal {6} tiles.');
  });

  it('keeps an approved part approved when it saves', async () => {
    review('approved');
    edit();
    type('Step 2', 'Shuffle the bag twice.');
    api.saveCard.mockResolvedValue(saved('setup', SETUP));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveCard).toHaveBeenCalled());
    expect(api.saveCard).toHaveBeenCalledWith('azul-test', 'setup', expect.any(String), true, '');
  });

  it('adds a rule with no source, deletes one, and saves the rest in order', async () => {
    const sheet = review();
    unfold(sheet, 'Scoring Rules');
    edit('Scoring Rules');
    fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    const added = screen.getByRole('textbox', { name: 'Rule 3' });
    expect(added).toHaveFocus();
    type('Rule 3', 'A coin is **1** point.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rule 1' }));
    api.saveCard.mockResolvedValue(saved('scoring', SCORING));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveCard).toHaveBeenCalledTimes(1));
    const { rules } = sent();
    expect(rules.map((r) => r.id)).toEqual(['r2', 'r3']);
    expect(rules[1]).toEqual({
      id: 'r3',
      text: 'A coin is **1** point.',
      counts: null,
      outcome: null,
      sources: [],
    });
  });

  it('moves a line with the arrow keys, which keep the focus on its handle', async () => {
    const sheet = review();
    unfold(sheet, 'Scoring Rules');
    edit('Scoring Rules');
    const handle = screen.getByRole('button', { name: 'Move Rule 2' });
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('The game ends with a full row.');
    expect(screen.getByRole('button', { name: 'Move Rule 1' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move Rule 1' }), { key: 'ArrowUp' });
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('The game ends with a full row.');
    api.saveCard.mockResolvedValue(saved('scoring', SCORING));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveCard).toHaveBeenCalled());
    expect(sent().rules.map((r) => r.id)).toEqual(['r2', 'r1']);
  });

  it('moves a line by dragging its handle', () => {
    const sheet = review();
    const scrollBy = vi.fn();
    Element.prototype.scrollBy = scrollBy;
    unfold(sheet, 'Scoring Rules');
    edit('Scoring Rules');
    const items = screen.getAllByRole('listitem');
    // Rows 40px tall, 100px apart: the first row's handle dragged below the second row's centre.
    items.forEach(
      (li, i) => (li.getBoundingClientRect = () => ({ top: i * 100, height: 40, bottom: i * 100 + 40 }) as DOMRect),
    );
    const handle = screen.getByRole('button', { name: 'Move Rule 1' });
    handle.setPointerCapture = vi.fn();
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 20 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 10 });
    expect(scrollBy).toHaveBeenCalledWith(0, -12);
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 130 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 130 });
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('The game ends with a full row.');
    // Near the sheet's edge the list scrolls under the pointer (jsdom has no layout: every box is at 0).
    expect(scrollBy).toHaveBeenCalledWith(0, 12);
    // A tap on the handle moves nothing; a cancelled drag neither.
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 20 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 20 });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 20 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 130 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(screen.getByRole('textbox', { name: 'Rule 1' })).toHaveValue('The game ends with a full row.');
  });

  it('will not save a part with every line deleted, and says so', () => {
    const sheet = review();
    unfold(sheet, 'Scoring Rules');
    edit('Scoring Rules');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rule 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Rule 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(api.saveCard).not.toHaveBeenCalled();
    expect(screen.getByText('Scoring Rules: Add at least one rule, or discard the part.')).toBeInTheDocument();
  });

  it('shows the server’s refusal and stays in edit mode with the text kept', async () => {
    review();
    edit();
    type('Step 1', 'See www.example.com');
    api.saveCard.mockResolvedValue({ ok: false, error: 'Step 1 has a link' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Step 1 has a link')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('See www.example.com');
  });

  it('asks before losing edits, on Cancel and on closing the sheet', () => {
    review();
    edit();
    type('Step 1', 'Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Discard your edits?' })).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Discard your edits?' })).getByRole('button', { name: 'Cancel' }),
    );
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Close Review cards' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves at once, with no question, when nothing changed', () => {
    review();
    edit();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    edit();
    fireEvent.click(screen.getByRole('button', { name: 'Close Review cards' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('discards edits on Cancel after the question is answered', () => {
    review();
    edit();
    type('Step 1', 'Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    edit();
    expect(screen.getByRole('textbox', { name: 'Step 1' })).toHaveValue('Deal {5} tiles.');
  });
});
