import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CardsRow from '../components/CardsRow';
import { fromWishlist } from '../utils/editTarget';
import { customOf, missingKinds, partSummary, rowState } from '../utils/cardsRow';
import { GamesContext, type GamesData } from '../context/gamesContextValue';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The Setup and score row of the edit sheet and the review sheet it opens (#517): its four states, that
// only a tap of Generate drafts anything, and that each part is approved or discarded on its own.

afterEach(() => vi.restoreAllMocks());

const SRC = { sources: [{ book: 1, page: 6, quote: 'Complete a horizontal row: 2 points' }] };
const SETUP = JSON.stringify({
  counts: [2, 3],
  levels: false,
  lines: [{ id: 'a', text: ['Deal ', { n: '5' }, ' tiles.'], counts: null, level: null, starts: false, ...SRC }],
});
const SCORING = JSON.stringify({ rules: [{ id: 'r', text: 'A row is **2** points', end: false, ...SRC }] });
const BOARD = JSON.stringify({
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
});
const HOWTO = JSON.stringify({
  lines: [{ id: 'h', section: 'goal', text: 'Win.', counts: null, level: null, ...SRC }],
});
const CUSTOM = JSON.stringify({ type: 'needs-custom', reason: 'Sets are scored each round.', sources: [] });
const card = (kind: string, status: 'draft' | 'approved', body: string) => ({ kind, status, body, updatedAt: 1 });

const target = {
  ...fromWishlist({
    id: 'tiny-towns',
    name: 'Azul',
    desc: '',
    blurb: '',
    short: '',
    yt: '',
    players: '2–4',
    min: 2,
    max: 4,
    dur: '30 min',
    mins: 30,
    kw: [],
    type: 'strategy',
    awards: [],
    source: 'owner',
    bgg: 1,
    detail: [],
  }),
};

const EMPTY_GAMES: GamesData = {
  wishlist: [],
  bgg: new Map(),
  collection: [],
  comingSoon: [],
  cards: new Map(),
  collectionStatus: 'loaded',
  loaded: true,
  failed: false,
  reload: () => {},
};

const show = (cards: ReturnType<typeof card>[], more = {}) => {
  const spy = stubGraphql({ GameCards: () => ({ gameCards: cards }), ...more });
  render(<CardsRow target={target} />);
  return spy;
};

describe('opening at the start', () => {
  it('opens the review at once when there is a card to see, as a sub-game’s pencil does', async () => {
    stubGraphql({ GameCards: () => ({ gameCards: [card('setup', 'draft', SETUP)] }) });
    render(<CardsRow target={target} openAtStart />);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('stays on the row, with Generate, when nothing is drafted yet', async () => {
    stubGraphql({ GameCards: () => ({ gameCards: [] }) });
    render(<CardsRow target={target} openAtStart />);
    expect(await screen.findByText('Not drafted')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not open the review by itself otherwise', async () => {
    show([card('setup', 'draft', SETUP)]);
    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the row states', () => {
  it('says nothing is drafted and has Generate, which asks nothing of Claude until it is tapped', async () => {
    const spy = show([]);
    expect(await screen.findByText('Not drafted')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate setup and score' })).toBeEnabled();
    expect(operations(spy).map((o) => o.operationName)).toEqual(['GameCards']);
  });

  it('has Review for a draft waiting', async () => {
    show([
      card('setup', 'draft', SETUP),
      card('scoring', 'approved', SCORING),
      card('calculator', 'approved', BOARD),
      card('howto', 'approved', HOWTO),
    ]);
    expect(await screen.findByText('Draft ready to review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
  });

  it('says how many parts are written, not Approved, while one has no card', async () => {
    show([card('setup', 'approved', SETUP), card('scoring', 'approved', SCORING)]);
    expect(await screen.findByText('2 of 4 parts written')).toBeInTheDocument();
    expect(screen.getByText('2 of 4 parts written').closest('span.flex')!.querySelector('svg')).toHaveClass(
      'text-warn-fg',
    );
    expect(screen.queryByText('Approved')).not.toBeInTheDocument();
  });

  it('says Approved and offers no Generate or Regenerate once every part is approved', async () => {
    show([
      card('setup', 'approved', SETUP),
      card('scoring', 'approved', SCORING),
      card('calculator', 'approved', BOARD),
      card('howto', 'approved', HOWTO),
    ]);
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generate|Regenerate/ })).not.toBeInTheDocument();
  });

  it('lets a part with nothing sourced be generated again while the others stay as they are', async () => {
    const spy = show([card('setup', 'draft', SETUP), card('scoring', 'approved', SCORING)], {
      GenerateGameCards: () => ({
        generateGameCards: { cards: [], kept: [], notStored: ['calculator'], unsourced: [] },
      }),
    });
    // With some parts written the row says Review; the missing part is generated from its own row in the sheet.
    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate setup and score' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate Score Calculator' }));
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'GenerateGameCards')).toBe(true));
    expect(operations(spy).find((o) => o.operationName === 'GenerateGameCards')!.variables).toEqual({
      id: 'tiny-towns',
      kinds: ['calculator'],
      part: '',
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close Review cards' }));
    expect(await screen.findByText('Draft: 2 of 4 parts written')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing sourced/)).not.toBeInTheDocument();
  });

  it('says how many parts are approved for a game that needs a custom score, and keeps the issue for the review', async () => {
    show([
      card('setup', 'approved', SETUP),
      card('scoring', 'approved', SCORING),
      card('calculator', 'approved', CUSTOM),
      card('howto', 'approved', HOWTO),
    ]);
    expect(await screen.findByText('3 of 4 approved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Why:/)).not.toBeInTheDocument();
  });

  it('shows the API’s refusal when the cards cannot be read', async () => {
    stubGraphql({ GameCards: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    render(<CardsRow target={target} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('owner sign-in required');
  });
});

describe('the status line', () => {
  const status = async (text: string) => (await screen.findByText(text)).closest('[role="status"]') as HTMLElement;

  it('has no icon before "Not drafted"', async () => {
    show([]);
    const none = await status('Not drafted');
    expect(none.querySelector('[aria-hidden]')).toBeNull();
  });

  it('puts an amber dot before a draft waiting', async () => {
    show([
      card('setup', 'draft', SETUP),
      card('scoring', 'draft', SCORING),
      card('calculator', 'draft', BOARD),
      card('howto', 'draft', HOWTO),
    ]);
    const line = await status('Draft ready to review');
    const icon = line.firstElementChild as HTMLElement;
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('bg-warn-fg', 'rounded-full');
    expect(line).toHaveClass('flex', 'items-center');
  });

  it('puts a green check before Approved and a warning mark before a custom score', async () => {
    show([
      card('setup', 'approved', SETUP),
      card('scoring', 'approved', SCORING),
      card('calculator', 'approved', BOARD),
      card('howto', 'approved', HOWTO),
    ]);
    expect((await status('Approved')).querySelector('svg')).toHaveClass('text-ok-fg');
    cleanup();
    show([card('calculator', 'approved', CUSTOM)]);
    expect((await status('0 of 4 approved')).querySelector('svg')).toHaveClass('text-warn-fg');
  });

  it('keeps the words in one truncating span so a long state never pushes the pill out', async () => {
    show([
      card('setup', 'draft', SETUP),
      card('scoring', 'draft', SCORING),
      card('calculator', 'draft', BOARD),
      card('howto', 'draft', HOWTO),
    ]);
    const line = await status('Draft ready to review');
    expect(screen.getByText('Draft ready to review')).toHaveClass('truncate', 'min-w-0');
    expect(line).toHaveTextContent('Draft ready to review');
  });
});

describe('Generate and the review sheet', () => {
  it('drafts on the tap, opens the review, and approves one part on its own', async () => {
    let stored: ReturnType<typeof card>[] = [];
    const drafts = [
      card('setup', 'draft', SETUP),
      card('scoring', 'draft', SCORING),
      card('calculator', 'draft', BOARD),
      card('howto', 'draft', HOWTO),
    ];
    const spy = show([], {
      GameCards: () => ({ gameCards: stored }),
      GenerateGameCards: () => ({
        generateGameCards: {
          cards: (stored = drafts),
          kept: [],
          notStored: [],
          unsourced: [{ kind: 'scoring', text: 'A row', reason: 'no quote' }],
        },
      }),
      SaveGameCard: (v: Record<string, unknown>) => {
        stored = stored.map((c) => (c.kind === v.kind ? { ...c, status: 'approved' as const } : c));
        return { saveGameCard: stored.find((c) => c.kind === v.kind) };
      },
    });
    // After Generate the row reads the cards as they stand.
    spy.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    // Folded: each part's name and what it holds.
    expect(within(sheet).getByText('Draft: 1 step')).toBeInTheDocument();
    expect(within(sheet).getByText('Draft: 1 rule, 1 quote not found')).toBeInTheDocument();
    expect(within(sheet).getByText('Draft: Scoreboard')).toBeInTheDocument();
    const rules = within(sheet).getByRole('region', { name: 'Scoring Rules' });
    fireEvent.click(within(rules).getByRole('button', { name: /^Scoring Rules/ }));
    expect(within(rules).getByText(/Left out, quote not found/)).toBeInTheDocument();
    fireEvent.click(within(rules).getByRole('button', { name: 'Approve rules' }));
    await waitFor(() => expect(within(sheet).getByText(/Approved: 1 rule/)).toBeInTheDocument());
    const saved = operations(spy).find((o) => o.operationName === 'SaveGameCard')!;
    expect(saved.variables).toEqual({ id: 'tiny-towns', kind: 'scoring', body: SCORING, approve: true, part: '' });
    // The others are still drafts.
    expect(within(sheet).getByRole('button', { name: 'Approve all' })).toBeEnabled();
  });

  it('asks the games query again after a part is approved, so the page behind shows it', async () => {
    const reload = vi.fn();
    const cards = [card('setup', 'draft', SETUP)];
    const spy = stubGraphql({
      GameCards: () => ({ gameCards: cards }),
      SaveGameCard: () => ({ saveGameCard: card('setup', 'approved', SETUP) }),
    });
    const value: GamesData = { ...EMPTY_GAMES, reload };
    render(
      <GamesContext.Provider value={value}>
        <CardsRow target={target} />
      </GamesContext.Provider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(operations(spy).some((o) => o.operationName === 'SaveGameCard')).toBe(true);
  });

  it('says it kept an approved part when Generate drafted nothing', async () => {
    const approved = [card('setup', 'approved', SETUP)];
    show(approved, {
      GenerateGameCards: () => ({
        generateGameCards: { cards: approved, kept: ['setup'], notStored: [], unsourced: [] },
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate Scoring Rules' }));
    await waitFor(() => expect(within(sheet).queryByText('Drafting…')).not.toBeInTheDocument());
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close Review cards' }));
    expect(await screen.findByText('Kept the approved setup.')).toBeInTheDocument();
  });

  it('discards a part and stays in the sheet, offering Generate for what is left', async () => {
    const spy = show([card('setup', 'draft', SETUP)], { DiscardGameCard: () => ({ discardGameCard: true }) });
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard all' }));
    expect(await within(sheet).findByRole('button', { name: 'Generate Setup' })).toBeInTheDocument();
    expect(operations(spy).find((o) => o.operationName === 'DiscardGameCard')!.variables).toEqual({
      id: 'tiny-towns',
      kind: 'setup',
      part: '',
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close Review cards' }));
    expect(await screen.findByText('Not drafted')).toBeInTheDocument();
  });

  it('asks before discarding an approved part, and keeps it when cancelled', async () => {
    const spy = show(
      [
        card('setup', 'approved', SETUP),
        card('scoring', 'draft', SCORING),
        card('calculator', 'draft', BOARD),
        card('howto', 'draft', HOWTO),
      ],
      { DiscardGameCard: () => ({ discardGameCard: true }) },
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Setup/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard setup' }));
    const ask = await screen.findByRole('dialog', { name: 'Discard Setup?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(operations(spy).some((o) => o.operationName === 'DiscardGameCard')).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard setup' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Discard Setup?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    await waitFor(() =>
      expect(operations(spy).find((o) => o.operationName === 'DiscardGameCard')!.variables).toEqual({
        id: 'tiny-towns',
        kind: 'setup',
        part: '',
      }),
    );
  });

  it('asks before Discard all when any part is approved, and not when every part is a draft', async () => {
    const spy = show([card('setup', 'approved', SETUP), card('scoring', 'draft', SCORING)], {
      DiscardGameCard: () => ({ discardGameCard: true }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard all' }));
    expect(await screen.findByRole('dialog', { name: 'Discard all the cards?' })).toBeInTheDocument();
    expect(operations(spy).some((o) => o.operationName === 'DiscardGameCard')).toBe(false);
  });

  it('gives each part’s own buttons a 44px tap area around a smaller control', async () => {
    show([card('setup', 'draft', SETUP)]);
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Setup/ }));
    for (const name of ['Discard setup', 'Approve setup']) {
      const button = within(sheet).getByRole('button', { name });
      expect(button.className).toContain('h-8');
      expect(button.className).toContain('max-sm:after:absolute');
    }
    expect(within(sheet).getByRole('button', { name: 'Approve all' }).className).toContain('h-8');
  });

  it('offers no Approve for a part the page could not read, only Discard', async () => {
    show([card('setup', 'draft', '{"counts":[2],"lines":[]}')]);
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    expect(within(sheet).getByText('Not written: unreadable, discard it')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Approve all' })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Setup/ }));
    expect(within(sheet).queryByRole('button', { name: 'Approve setup' })).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Discard setup' })).toBeInTheDocument();
  });

  it('offers no Approve for a part the game has written in code, and says why', async () => {
    stubGraphql({
      GameCards: () => ({ gameCards: [card('setup', 'draft', SETUP), card('scoring', 'draft', SCORING)] }),
    });
    // Azul's setup card is written in code; its Scoring Rules are not.
    render(<CardsRow target={{ ...target, id: 'azul', name: 'Azul' }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Setup/ }));
    expect(within(sheet).getByText(/already has its Setup written in code/)).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Approve setup' })).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Discard setup' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Scoring Rules/ }));
    expect(within(sheet).getByRole('button', { name: 'Approve rules' })).toBeInTheDocument();
  });

  it('says the refusal and keeps the part when a save is refused', async () => {
    show([card('setup', 'draft', SETUP)], {
      SaveGameCard: () => gqlError('A card is written in code for this game.', 'CODE_CARD'),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve all' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('A card is written in code for this game.');
  });
});

describe('what the row and review say of the parts', () => {
  const parts = (...kinds: [string, 'draft' | 'approved', string][]) =>
    kinds.map(([kind, status, body]) => ({ kind: kind as 'setup', status, card: JSON.parse(body) as never }));
  it('puts a waiting draft before custom before approved', () => {
    expect(rowState([])).toBe('none');
    expect(rowState(parts(['calculator', 'approved', CUSTOM]))).toBe('custom');
    expect(rowState(parts(['calculator', 'approved', CUSTOM], ['setup', 'draft', SETUP]))).toBe('draft');
    expect(customOf(parts(['setup', 'approved', SETUP]))).toBeNull();
  });
  it('names the parts with no card, which is all of them when nothing is drafted', () => {
    expect(missingKinds([])).toEqual(['setup', 'scoring', 'calculator', 'howto']);
    expect(missingKinds(parts(['setup', 'draft', SETUP], ['calculator', 'approved', BOARD]))).toEqual([
      'scoring',
      'howto',
    ]);
    expect(
      missingKinds(
        parts(
          ['setup', 'draft', SETUP],
          ['scoring', 'draft', SCORING],
          ['calculator', 'draft', BOARD],
          ['howto', 'draft', HOWTO],
        ),
      ),
    ).toEqual([]);
  });
  it('summarises each calculator type', () => {
    expect(partSummary('calculator', JSON.parse(CUSTOM))).toBe('Needs a custom calculator');
    expect(partSummary('calculator', JSON.parse(BOARD))).toBe('Scoreboard');
  });
});

describe('a game with its cards in code', () => {
  it('says so and opens the review with no card saved', async () => {
    const spy = stubGraphql({ GameCards: () => ({ gameCards: [] }) });
    render(<CardsRow target={{ ...target, id: 'azul' }} />);
    expect(await screen.findByText('Written in code')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review the cards for Azul' }));
    expect(screen.getByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
    expect(operations(spy).map((o) => o.operationName)).toEqual(['GameCards']);
  });
});

// Mutation tests (#517): what the row says while it reads, drafts and fails, and when a tap opens the review.

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
const GENERATED = (cards: ReturnType<typeof card>[], more: object = {}) => ({
  generateGameCards: { cards, kept: [], notStored: [], unsourced: [], ...more },
});
const drafts3 = [
  card('setup', 'draft', SETUP),
  card('scoring', 'draft', SCORING),
  card('calculator', 'draft', BOARD),
  card('howto', 'draft', HOWTO),
];

describe('reading the cards', () => {
  it('says Reading while it reads, and Not drafted once the read is refused', async () => {
    const gate = deferred<void>();
    stubGraphql({
      GameCards: async () => {
        await gate.promise;
        return gqlError('owner sign-in required', 'FORBIDDEN', 403);
      },
    });
    render(<CardsRow target={target} />);
    expect(screen.getByText('Reading…')).toBeInTheDocument();
    gate.resolve();
    expect(await screen.findByRole('alert')).toHaveTextContent('owner sign-in required');
    expect(screen.getByText('Not drafted')).toBeInTheDocument();
    expect(screen.queryByText('Reading…')).not.toBeInTheDocument();
  });

  it('ignores a read that finishes after the sheet moved to another game', async () => {
    const gate = deferred<void>();
    stubGraphql({
      GameCards: async (variables) => {
        if (variables.id !== 'tiny-towns') return { gameCards: [] };
        await gate.promise;
        return { gameCards: [card('setup', 'draft', SETUP)] };
      },
    });
    const view = render(<CardsRow target={target} />);
    view.rerender(<CardsRow target={{ ...target, id: 'other', name: 'Other' }} />);
    expect(await screen.findByText('Not drafted')).toBeInTheDocument();
    await act(async () => {
      gate.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByText('Not drafted')).toBeInTheDocument();
    expect(screen.queryByText('Draft ready to review')).not.toBeInTheDocument();
  });

  it('opens the review of a game in code once its cards are read, with nothing to discard', async () => {
    const gate = deferred<void>();
    stubGraphql({
      GameCards: async () => {
        await gate.promise;
        return { gameCards: [] };
      },
    });
    render(<CardsRow target={{ ...target, id: 'azul' }} />);
    expect(screen.queryByRole('button', { name: 'Review the cards for Azul' })).not.toBeInTheDocument();
    gate.resolve();
    await screen.findByText('Written in code');
    fireEvent.click(screen.getByRole('button', { name: 'Review the cards for Azul' }));
    const sheet = screen.getByRole('dialog', { name: 'Review cards for Azul' });
    expect(within(sheet).getByRole('button', { name: 'Discard all' })).toBeDisabled();
  });
});

describe('drafting', () => {
  it('says Drafting while Generate runs, with no way in to the review, then goes back', async () => {
    const gate = deferred<void>();
    const spy = show([], {
      GenerateGameCards: async () => {
        await gate.promise;
        return GENERATED([card('setup', 'draft', SETUP), card('scoring', 'draft', SCORING)]);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    expect(await screen.findByText('Drafting…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generating' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('button', { name: /^Review the cards/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Setup and score'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    gate.resolve();
    expect(await screen.findByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
    expect(screen.queryByText('Drafting…')).not.toBeInTheDocument();
    expect(operations(spy).filter((o) => o.operationName === 'GenerateGameCards')).toHaveLength(1);
  });

  it('shows the refusal of a draft and gives Generate back', async () => {
    show([], { GenerateGameCards: () => gqlError('Claude is busy', 'BAD_REQUEST', 400) });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Claude is busy');
    expect(screen.queryByText('Drafting…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate setup and score' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks Claude for every part with no cards, and for the missing ones otherwise', async () => {
    const spy = show([], { GenerateGameCards: () => GENERATED([], { notStored: ['setup'] }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
    expect(operations(spy).find((o) => o.operationName === 'GenerateGameCards')!.variables.kinds).toBeNull();
  });

  it('clears the last note and refusal when it drafts again', async () => {
    const gate = deferred<void>();
    let calls = 0;
    show([], {
      GenerateGameCards: async () => {
        calls += 1;
        if (calls === 1) return GENERATED([], { notStored: ['setup'] });
        await gate.promise;
        return GENERATED([]);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    await waitFor(() => expect(calls).toBe(1));
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Generate setup and score' }));
    await screen.findByText('Drafting…');
    gate.resolve();
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
  });

  it('clears a refusal when it drafts again', async () => {
    const gate = deferred<void>();
    let calls = 0;
    show([], {
      GenerateGameCards: async () => {
        calls += 1;
        if (calls === 1) return gqlError('Claude is busy', 'BAD_REQUEST', 400);
        await gate.promise;
        return GENERATED([]);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Generate setup and score' }));
    await screen.findByText('Drafting…');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    gate.resolve();
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
  });

  it('opens the review when any part came back a draft, even beside an approved one', async () => {
    const mixed = [card('setup', 'approved', SETUP), card('scoring', 'draft', SCORING)];
    show([], { GenerateGameCards: () => GENERATED(mixed), GameCards: () => ({ gameCards: mixed }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    expect(await screen.findByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
  });

  it('opens it from the row, from its button and from the Review pill, and shuts it on close', async () => {
    show(drafts3);
    await screen.findByText('Draft ready to review');
    const row = screen.getByText('Setup and score').closest('[role="presentation"]')!;
    fireEvent.click(row);
    expect(screen.getByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Review the cards/ }));
    expect(screen.getByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
  });

  it('opens the review for a game with no cards, so each part can be generated on its own', async () => {
    show([]);
    await screen.findByText('Not drafted');
    fireEvent.click(screen.getByRole('button', { name: /^Review the cards/ }));
    expect(screen.getByRole('dialog', { name: 'Review cards for Azul' })).toBeInTheDocument();
  });

  it('keeps the Review pill and says no why for a custom score beside a draft', async () => {
    show([
      card('setup', 'draft', SETUP),
      card('scoring', 'approved', SCORING),
      card('calculator', 'approved', CUSTOM),
      card('howto', 'approved', HOWTO),
    ]);
    expect(await screen.findByText('Draft ready to review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Why:/)).not.toBeInTheDocument();
  });
});

describe('what a draft leaves on the row', () => {
  it('opens no review, and keeps no note, when the draft held no draft part and kept nothing', async () => {
    show([], {
      GenerateGameCards: () => GENERATED([card('setup', 'approved', SETUP)]),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/Kept the approved/)).not.toBeInTheDocument();
  });

  it('clears the note of an earlier draft as soon as the next one starts', async () => {
    const gate = deferred<void>();
    let runs = 0;
    show([], {
      GenerateGameCards: async () => {
        runs += 1;
        if (runs === 1) return GENERATED([card('setup', 'approved', SETUP)], { kept: ['setup'] });
        await gate.promise;
        return GENERATED([]);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Generate setup and score' }));
    expect(await screen.findByText('Kept the approved setup.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate setup and score' }));
    expect(await screen.findByText('Drafting…')).toBeInTheDocument();
    expect(screen.queryByText('Kept the approved setup.')).not.toBeInTheDocument();
    gate.resolve();
    await waitFor(() => expect(screen.queryByText('Drafting…')).not.toBeInTheDocument());
  });

  it('says Drafting only on the part the sheet asked for', async () => {
    const gate = deferred<void>();
    show([card('setup', 'approved', SETUP)], {
      GenerateGameCards: async () => {
        await gate.promise;
        return GENERATED([]);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Review the cards/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate Scoring Rules' }));
    expect(await within(sheet).findByRole('button', { name: 'Generate Scoring Rules' })).toHaveTextContent('Drafting…');
    expect(within(sheet).getByRole('button', { name: 'Generate Score Calculator' })).toHaveTextContent(/^Generate$/);
    gate.resolve();
    await waitFor(() => expect(within(sheet).queryByText('Drafting…')).not.toBeInTheDocument());
  });
});

describe('a part written in code', () => {
  it('counts as written, so a game with the rest approved says Approved', async () => {
    // Azul's setup card is written in code, so with its Scoring Rules, calculator and How to play approved nothing is unwritten.
    stubGraphql({
      GameCards: () => ({
        gameCards: [
          card('scoring', 'approved', SCORING),
          card('calculator', 'approved', BOARD),
          card('howto', 'approved', HOWTO),
        ],
      }),
    });
    render(<CardsRow target={{ ...target, id: 'azul', name: 'Azul' }} />);
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.queryByText(/parts written/)).not.toBeInTheDocument();
  });
});

describe('a part of the game', () => {
  const inPart = { ...target, part: { slug: 'hearts', name: 'Hearts' } };

  it('reads and drafts the part’s own cards, and names it on the row and in the sheet', async () => {
    const spy = stubGraphql({
      GameCards: () => ({ gameCards: [card('setup', 'draft', SETUP)] }),
      GenerateGameCards: () => ({
        generateGameCards: { cards: [], kept: [], notStored: [], unsourced: [] },
      }),
    });
    render(<CardsRow target={inPart} />);
    expect(operations(spy)[0]).toMatchObject({
      operationName: 'GameCards',
      variables: { id: 'tiny-towns', part: 'hearts' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Review the cards for Hearts' }));
    const sheet = await screen.findByRole('dialog', { name: 'Review cards for Hearts' });
    expect(within(sheet).getByRole('heading', { name: 'Review cards · Hearts' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Generate Scoring Rules' }));
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'GenerateGameCards')).toBe(true));
    expect(operations(spy).find((o) => o.operationName === 'GenerateGameCards')!.variables).toEqual({
      id: 'tiny-towns',
      kinds: ['scoring'],
      part: 'hearts',
    });
  });

  it('asks for the game’s own cards, with no part, when no game inside it was showing', async () => {
    const spy = show([]);
    await screen.findByText('Not drafted');
    expect(operations(spy)[0]!.variables).toEqual({ id: 'tiny-towns', part: '' });
  });
});
