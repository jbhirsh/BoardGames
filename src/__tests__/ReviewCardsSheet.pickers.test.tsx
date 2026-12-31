// The review sheet's pickers and what saving hands back (split from ReviewCardsSheet.test.tsx).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ReviewCardsSheet from '../components/ReviewCardsSheet';
import type { OwnerCard } from '../client/gameCardsApi';
import { stubGraphql } from './helpers/graphqlFetch';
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
const NONE = { type: 'none', why: 'A co-op: you win or lose together.', sources: [] };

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

// Mutation tests (#517): picker edges, save/discard results, part open and approve states.

function reviewWith(
  cards: OwnerCard[],
  options: {
    gameId?: string;
    unsourced?: { kind: string; text: string; reason: string }[];
    onChange?: (cards: OwnerCard[]) => void;
    onClose?: () => void;
  } = {},
) {
  const sheet = (next: OwnerCard[]) => (
    <MemoryRouter>
      <ReviewCardsSheet
        gameId={options.gameId ?? 'azul-test'}
        name="Azul"
        cards={next}
        unsourced={options.unsourced ?? []}
        generating={false}
        drafting={[]}
        onGenerate={vi.fn()}
        onChange={options.onChange ?? vi.fn()}
        onClose={options.onClose ?? vi.fn()}
      />
    </MemoryRouter>
  );
  const view = render(sheet(cards));
  return {
    dialog: screen.getByRole('dialog', { name: 'Review cards for Azul' }),
    rerender: (next: OwnerCard[]) => view.rerender(sheet(next)),
  };
}
const line = (id: string, text: string, extra: object = {}) => ({
  id,
  text: [text],
  counts: null,
  level: null,
  starts: false,
  ...SRC,
  ...extra,
});
const pickerNames = (el: HTMLElement) =>
  within(el)
    .queryAllByRole('group')
    .map((g) => g.getAttribute('aria-label'));

describe('the setup card’s pickers, one at a time', () => {
  const LEVELS = {
    counts: [2, 3],
    levels: true,
    lines: [line('n', 'Beginners', { level: 'new' }), line('e', 'Veterans', { level: 'experienced' })],
  };

  it('goes back to New players after Experienced', () => {
    const { dialog } = reviewWith([owner('setup', 'draft', LEVELS)]);
    open(dialog, 'Setup');
    const setup = part(dialog, 'Setup');
    expect(within(setup).getByRole('button', { name: 'New players' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(setup).getByRole('button', { name: 'Experienced' }));
    expect(within(setup).getByText('Veterans')).toBeVisible();
    expect(within(setup).queryByText('Beginners')).not.toBeInTheDocument();
    fireEvent.click(within(setup).getByRole('button', { name: 'New players' }));
    expect(within(setup).getByText('Beginners')).toBeVisible();
    expect(within(setup).queryByText('Veterans')).not.toBeInTheDocument();
  });

  it('offers only the level switch where no line is for some counts only', () => {
    const { dialog } = reviewWith([owner('setup', 'draft', LEVELS)]);
    open(dialog, 'Setup');
    expect(pickerNames(part(dialog, 'Setup'))).toEqual(['Setup for']);
  });

  it('offers only the player count where no line is for a level', () => {
    const body = { counts: [2, 3], levels: false, lines: [line('a', 'Two only', { counts: [2] })] };
    const { dialog } = reviewWith([owner('setup', 'draft', body)]);
    open(dialog, 'Setup');
    expect(pickerNames(part(dialog, 'Setup'))).toEqual(['Players']);
  });

  it('offers both, the count first', () => {
    const body = { ...LEVELS, lines: [...LEVELS.lines, line('a', 'Two only', { counts: [2] })] };
    const { dialog } = reviewWith([owner('setup', 'draft', body)]);
    open(dialog, 'Setup');
    expect(pickerNames(part(dialog, 'Setup'))).toEqual(['Players', 'Setup for']);
  });

  it('offers no count for a card of one count, even with a line for it', () => {
    const body = { counts: [2], levels: false, lines: [line('a', 'Two only', { counts: [2] })] };
    const { dialog } = reviewWith([owner('setup', 'draft', body)]);
    open(dialog, 'Setup');
    expect(pickerNames(part(dialog, 'Setup'))).toEqual([]);
    expect(within(part(dialog, 'Setup')).getByText('Two only')).toBeVisible();
  });

  it('puts the counts in order and starts at the lowest', () => {
    const body = {
      counts: [4, 2, 3],
      levels: false,
      lines: [line('a', 'Two only', { counts: [2] }), line('b', 'Four only', { counts: [4] })],
    };
    const { dialog } = reviewWith([owner('setup', 'draft', body)]);
    open(dialog, 'Setup');
    const setup = part(dialog, 'Setup');
    expect(
      within(setup)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(expect.arrayContaining(['2', '3', '4']));
    const picker = within(setup).getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '3', '4']);
    expect(within(setup).getByText('Two only')).toBeVisible();
  });

  it('follows the card when its counts change under it', () => {
    const at = (counts: number[]) =>
      owner('setup', 'draft', { counts, levels: false, lines: [line('a', 'Low', { counts: [counts[0]] })] });
    const { dialog, rerender } = reviewWith([at([2, 3])]);
    open(dialog, 'Setup');
    rerender([at([3, 4])]);
    const picker = within(part(dialog, 'Setup')).getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['3', '4']);
  });
});

describe('the Scoring Rules’ picker edges', () => {
  it('starts at the lowest count, which is not always two', () => {
    const rules = { rules: [line('a', 'Three players only', { counts: [3], text: 'Three **3**', outcome: null })] };
    const { dialog } = reviewWith([
      owner('setup', 'draft', { ...SETUP, counts: [4, 3] }),
      owner('scoring', 'draft', rules),
    ]);
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).getByText(/Three/)).toBeVisible();
  });

  it('marks each starred number in a rule for some counts, and nothing between them', () => {
    const rules = {
      rules: [{ ...line('a', ''), counts: [2], text: 'Take **2** and then **3** more cards.', outcome: null }],
    };
    const { dialog } = reviewWith([owner('setup', 'draft', SETUP), owner('scoring', 'draft', rules)]);
    open(dialog, 'Scoring Rules');
    const bold = within(part(dialog, 'Scoring Rules')).getAllByText(/^[23]$/, { selector: 'b' });
    expect(bold.map((b) => b.textContent)).toEqual(['2', '3']);
    expect(part(dialog, 'Scoring Rules').textContent).toContain('Take 2 and then 3 more cards.');
    expect(part(dialog, 'Scoring Rules').querySelectorAll('b')).toHaveLength(2);
  });

  it('marks a starred number of any length', () => {
    const rules = { rules: [{ ...line('a', ''), counts: [2], text: 'Score **12** points.', outcome: null }] };
    const { dialog } = reviewWith([owner('setup', 'draft', SETUP), owner('scoring', 'draft', rules)]);
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).getByText('12', { selector: 'b' })).toBeVisible();
  });

  it('keeps the rule’s own words when it starts with a marked number', () => {
    const rules = { rules: [{ ...line('a', ''), counts: [2], text: '**2** points each.', outcome: null }] };
    const { dialog } = reviewWith([owner('setup', 'draft', SETUP), owner('scoring', 'draft', rules)]);
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).getByText('2', { selector: 'b' })).toHaveClass('text-blue');
  });

  it('says when the game ends, only for a rule that does', () => {
    const rules = {
      rules: [
        { ...line('a', ''), text: 'Ends the game', outcome: 'win' },
        { ...line('b', ''), text: 'Keeps going', outcome: null },
      ],
    };
    const { dialog } = reviewWith([owner('scoring', 'draft', rules)]);
    open(dialog, 'Scoring Rules');
    const rows = within(part(dialog, 'Scoring Rules')).getAllByRole('listitem');
    expect(within(rows[0]).getByText('You win')).toBeVisible();
    expect(within(rows[1]).queryByText('You win')).not.toBeInTheDocument();
  });

  it('follows the rules when they change under it', () => {
    const at = (counts: number[]) =>
      owner('scoring', 'draft', { rules: [{ ...line('a', ''), counts, text: 'For some', outcome: null }] });
    const { dialog, rerender } = reviewWith([at([2, 3])]);
    open(dialog, 'Scoring Rules');
    rerender([at([5, 6])]);
    const picker = within(part(dialog, 'Scoring Rules')).getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['5', '6']);
  });

  it('follows the setup card’s counts when they change under it', () => {
    const rules = owner('scoring', 'draft', { rules: [{ ...line('a', ''), counts: [2], text: 'x', outcome: null }] });
    const { dialog, rerender } = reviewWith([owner('setup', 'draft', { ...SETUP, counts: [2, 3] }), rules]);
    open(dialog, 'Scoring Rules');
    rerender([owner('setup', 'draft', { ...SETUP, counts: [2, 6] }), rules]);
    const picker = within(part(dialog, 'Scoring Rules')).getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '6']);
  });
});

describe('what the calculator is given from the other parts', () => {
  it('takes the seats from the setup card’s counts, two to six without one', () => {
    const { dialog } = reviewWith([
      owner('setup', 'draft', { ...SETUP, counts: [3, 5] }),
      owner('calculator', 'draft', BOARD),
    ]);
    open(dialog, 'Score Calculator');
    expect(within(part(dialog, 'Score Calculator')).getByText(/Number of players, 3 to 5/)).toBeVisible();
  });

  it('says two to six with no setup card', () => {
    const { dialog } = reviewWith([owner('calculator', 'draft', BOARD)]);
    open(dialog, 'Score Calculator');
    expect(within(part(dialog, 'Score Calculator')).getByText(/Number of players, 2 to 6/)).toBeVisible();
  });

  it('does not repeat the Scoring Rules under a note: they have their own part', () => {
    const { dialog } = reviewWith([owner('scoring', 'draft', SCORING), owner('calculator', 'draft', NONE)]);
    open(dialog, 'Score Calculator');
    expect(within(part(dialog, 'Score Calculator')).queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });
});

describe('the setup card’s frame', () => {
  it('has no frame for the pickers when neither picker is offered', () => {
    const { dialog } = reviewWith([owner('setup', 'draft', { ...SETUP, counts: [2] })]);
    open(dialog, 'Setup');
    expect(part(dialog, 'Setup').lastElementChild!.firstElementChild!.tagName).toBe('UL');
  });

  it('has the frame when one is', () => {
    const body = { counts: [2, 3], levels: false, lines: [line('a', 'Two only', { counts: [2] })] };
    const { dialog } = reviewWith([owner('setup', 'draft', body)]);
    open(dialog, 'Setup');
    expect(part(dialog, 'Setup').lastElementChild!.firstElementChild!.tagName).toBe('DIV');
  });
});

describe('opening and closing a part', () => {
  it('closes a part whose card is gone', () => {
    const cards = all(BOARD);
    const { dialog, rerender } = reviewWith(cards);
    open(dialog, 'Setup');
    rerender([cards[1], cards[2]]);
    const button = within(part(dialog, 'Setup')).getByRole('button', { name: /^Setup/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toBeDisabled();
  });

  it('has no can’t-approve note over a draft the page cannot read', () => {
    const { dialog } = reviewWith([owner('scoring', 'draft', '{"nope":1}')], { gameId: 'love-letter' });
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).queryByText(/can't be approved/)).toBeNull();
  });

  it('opens one part at a time and shuts it again', () => {
    const { dialog } = reviewWith(all(BOARD));
    const expanded = (name: string) =>
      within(part(dialog, name))
        .getByRole('button', { name: (label: string) => label.startsWith(name) })
        .getAttribute('aria-expanded');
    expect(expanded('Setup')).toBe('false');
    open(dialog, 'Setup');
    expect(expanded('Setup')).toBe('true');
    open(dialog, 'Scoring Rules');
    expect([expanded('Setup'), expanded('Scoring Rules')]).toEqual(['false', 'true']);
    open(dialog, 'Scoring Rules');
    expect(expanded('Scoring Rules')).toBe('false');
  });

  it('shows no chevron on a part with no card and one on the rest', () => {
    const { dialog } = reviewWith([owner('setup', 'draft', SETUP)]);
    expect(
      within(part(dialog, 'Scoring Rules'))
        .getByRole('button', { name: /^Scoring Rules/ })
        .querySelector('.row-chevron'),
    ).toBeNull();
    expect(
      within(part(dialog, 'Setup'))
        .getByRole('button', { name: /^Setup/ })
        .querySelector('.row-chevron'),
    ).not.toBeNull();
  });

  it('offers Approve on a readable draft, and only Discard on an approved or unreadable part', () => {
    const { dialog } = reviewWith([
      owner('setup', 'draft', SETUP),
      owner('scoring', 'approved', SCORING),
      owner('calculator', 'draft', '{"nope":1}'),
    ]);
    open(dialog, 'Setup');
    expect(within(part(dialog, 'Setup')).getByRole('button', { name: 'Approve setup' })).toBeVisible();
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(within(part(dialog, 'Scoring Rules')).getByRole('button', { name: /^Discard/ })).toBeVisible();
    open(dialog, 'Score Calculator');
    const calculator = part(dialog, 'Score Calculator');
    expect(within(calculator).queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(within(calculator).queryByText(/can't be approved/)).toBeNull();
    expect(within(calculator).getByRole('button', { name: /^Discard/ })).toBeVisible();
  });

  it('names the quotes left out only under their own part', () => {
    const { dialog } = reviewWith(all(BOARD), {
      unsourced: [{ kind: 'setup', text: 'Lost step', reason: 'x' }],
    });
    open(dialog, 'Setup');
    expect(within(part(dialog, 'Setup')).getByText(/Left out, quote not found on its page: Lost step/)).toBeVisible();
    open(dialog, 'Scoring Rules');
    expect(within(part(dialog, 'Scoring Rules')).queryByText(/Left out/)).toBeNull();
  });
});

describe('saving and discarding hand back the parts', () => {
  it('replaces only the part saved, keeping the others as they were', async () => {
    api.saveCard.mockReset();
    const approved = owner('scoring', 'approved', SCORING);
    api.saveCard.mockResolvedValue({ ok: true, data: approved });
    const onChange = vi.fn();
    const cards = all(BOARD);
    const { dialog } = reviewWith(cards, { onChange });
    open(dialog, 'Scoring Rules');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve rules' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([cards[0], approved, cards[2], cards[3]]));
    expect(within(dialog).getByText('Saved. Visitors now see Scoring Rules.')).toBeVisible();
    expect(api.saveCard).toHaveBeenCalledWith('azul-test', 'scoring', cards[1].body, true, '');
  });

  it('keeps a part whose save returned nothing as it was', async () => {
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValue({ ok: true });
    const onChange = vi.fn();
    const cards = all(BOARD);
    const { dialog } = reviewWith(cards, { onChange });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve all' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(cards));
  });

  it('hands back what is left after a discard, says what went, and stays open', async () => {
    api.discardCard.mockReset();
    api.discardCard.mockResolvedValue({ ok: true });
    const onChange = vi.fn();
    const onClose = vi.fn();
    const cards = all(BOARD);
    const { dialog } = reviewWith(cards, { onChange, onClose });
    open(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard setup' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([cards[1], cards[2], cards[3]]));
    expect(within(dialog).getByText('Discarded Setup.')).toBeVisible();
    expect(api.discardCard).toHaveBeenCalledWith('azul-test', 'setup', '');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('counts as it discards every part, and stays open for them to be generated again', async () => {
    api.discardCard.mockReset();
    api.discardCard.mockResolvedValue({ ok: true });
    const onChange = vi.fn();
    const onClose = vi.fn();
    const { dialog } = reviewWith(all(BOARD), { onChange, onClose });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard all' }));
    expect(await within(dialog).findByText('Discarding 1 of 4…')).toBeVisible();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([]));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shuts the buttons while it saves, and opens them after', async () => {
    api.saveCard.mockReset();
    let finish!: (value: unknown) => void;
    api.saveCard.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const { dialog } = reviewWith(all(BOARD));
    const approveAll = within(dialog).getByRole('button', { name: 'Approve all' });
    const discardAll = within(dialog).getByRole('button', { name: 'Discard all' });
    expect(discardAll).toBeEnabled();
    fireEvent.click(approveAll);
    await waitFor(() => expect(approveAll).toBeDisabled());
    expect(discardAll).toBeDisabled();
    expect(discardAll).toHaveClass('disabled:cursor-wait');
    finish({ ok: false, error: 'Not saved: stop.' });
    await within(dialog).findByText('Not saved: stop.');
    expect(approveAll).toBeEnabled();
    expect(discardAll).toBeEnabled();
  });

  it('clears an earlier refusal when it tries again', async () => {
    api.saveCard.mockReset();
    api.saveCard.mockResolvedValueOnce({ ok: false, error: 'Not saved: first.' });
    const { dialog } = reviewWith(all(BOARD));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve all' }));
    await within(dialog).findByText('Not saved: first.');
    api.saveCard.mockImplementation((_id: string, kind: CardKind, body: string) =>
      Promise.resolve({
        ok: true,
        data: owner(kind, 'approved', body),
      }),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve all' }));
    await waitFor(() => expect(within(dialog).queryByText('Not saved: first.')).toBeNull());
    await within(dialog).findByText(/Saved\. Visitors now see/);
  });

  it('has nothing to discard with no cards', () => {
    const { dialog } = reviewWith([]);
    expect(within(dialog).getByRole('button', { name: 'Discard all' })).toBeDisabled();
  });
});

describe('asking before an approved part is discarded', () => {
  const ask = () => screen.getByRole('dialog', { name: /^Discard/ });

  it('discards a draft at once, with no question', async () => {
    api.discardCard.mockReset();
    api.discardCard.mockResolvedValue({ ok: true });
    const { dialog } = reviewWith(all(BOARD));
    open(dialog, 'Setup');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard setup' }));
    await waitFor(() => expect(api.discardCard).toHaveBeenCalled());
    expect(screen.queryByRole('dialog', { name: /^Discard/ })).toBeNull();
  });

  it('asks about one approved part by name, and discards it on yes', async () => {
    api.discardCard.mockReset();
    api.discardCard.mockResolvedValue({ ok: true });
    const { dialog } = reviewWith(all(BOARD, 'approved'));
    open(dialog, 'Scoring Rules');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard rules' }));
    const sheet = ask();
    expect(within(sheet).getByText('Discard Scoring Rules?')).toBeVisible();
    expect(within(sheet).getByText(/Visitors stop seeing Scoring Rules as soon as it is gone/)).toBeVisible();
    expect(api.discardCard).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(api.discardCard).toHaveBeenCalledWith('azul-test', 'scoring', ''));
  });

  it('asks about all of them, naming only the approved ones', () => {
    const { dialog } = reviewWith([
      owner('setup', 'approved', SETUP),
      owner('scoring', 'draft', SCORING),
      owner('calculator', 'approved', BOARD),
    ]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard all' }));
    const sheet = ask();
    expect(within(sheet).getByText('Discard all the cards?')).toBeVisible();
    expect(within(sheet).getByText(/Visitors stop seeing Setup, Score Calculator as soon as/)).toBeVisible();
  });
});

describe("the pictures of a game's pieces", () => {
  it('open from their underlined words in each part, as on the rules page', async () => {
    const image = 'data:image/webp;base64,UklGRAAAAABXRUJQ';
    stubGraphql({
      RulePictures: ({ names }) => ({
        rulePictures: (names as string[]).map((name) => ({ name, image, dark: null })),
      }),
    });
    const line = { ...SETUP.lines[0], text: ['Place the robber.'] };
    const sheet = review([owner('setup', 'draft', { ...SETUP, lines: [line] })], [], 'catan');
    const setup = part(sheet, 'Setup');
    const word = await within(setup).findByLabelText('robber, show its picture');
    expect(setup.querySelector('li img')).toBeNull();
    fireEvent.click(word);
    expect(document.querySelector('img')).toHaveAttribute('src', image);
  });
});
