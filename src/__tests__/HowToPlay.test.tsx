import { describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import HowToPlay from '../components/HowToPlay';
import type { HowtoLine } from '../data/gameCards';

const LINES: HowtoLine[] = [
  { id: 'a', section: 'goal', text: 'Reach 10 points first.' },
  { id: 'b', section: 'turn', text: 'Roll the dice.', page: 3, quote: 'Roll.' },
  { id: 'c', section: 'turn', text: 'With **4** players, pair up.', page: 4 },
];

function setup(over: Partial<React.ComponentProps<typeof HowToPlay>> = {}) {
  const props = {
    lines: LINES,
    counts: [2, 3, 4] as number[],
    players: 4 as number | null,
    onPlayers: vi.fn(),
    pdf: '/rules/x.pdf',
    label: 'Rulebook',
    readerFailed: false,
    onOpen: vi.fn(),
    ...over,
  };
  render(<HowToPlay {...props} />);
  return props;
}

describe('HowToPlay, a line with several sources', () => {
  it('draws a chip for each, 44px tall, and opens the reader on the one pressed', () => {
    const more = [{ page: 5, quote: 'Second.' }];
    const lines: HowtoLine[] = [
      { id: 'a', section: 'turn', text: 'Roll.', page: 3, quote: 'First.', more },
      { id: 'b', section: 'turn', text: 'Move.', page: 8 },
    ];
    const { onOpen } = setup({ lines });
    const [first, second] = screen.getAllByRole('link', { name: /^Rulebook, p\.[35]$/ });
    expect(first).toHaveClass('h-11');
    expect(second).toHaveClass('h-11');
    expect(screen.getByRole('link', { name: 'Rulebook, p.8' })).toHaveClass('h-11');
    fireEvent.click(second);
    expect(onOpen).toHaveBeenCalledWith({ page: 5, quote: 'Second.' });
  });
});

describe('HowToPlay, a line with no source', () => {
  it('draws no chip column for it', () => {
    setup();
    const bare = screen.getAllByRole('listitem').find((li) => li.textContent?.includes('Reach 10 points first.'))!;
    expect(within(bare).queryByRole('link')).toBeNull();
    expect(bare.querySelector('.flex-col')).toBeNull();
  });
});

describe('HowToPlay', () => {
  it('groups lines under their headings, numbers the turn, and draws a counted number blue', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Goal' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A turn' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'First game' })).toBeNull();
    const turn = screen.getByRole('region', { name: 'A turn' });
    expect(
      within(turn)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1Roll the dice.Rulebook, p.3', '2With 4 players, pair up.Rulebook, p.4']);
    expect(screen.getByText('4', { selector: 'b' })).toHaveClass('text-blue');
  });

  it('opens the reader on a page chip', () => {
    const { onOpen } = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Rulebook, p.3' }));
    expect(onOpen).toHaveBeenCalledWith({ page: 3, quote: 'Roll.' });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('leaves a modified click to the browser, and links the PDF when the reader failed', () => {
    const { onOpen } = setup();
    fireEvent.click(screen.getByRole('link', { name: 'Rulebook, p.3' }), { metaKey: true });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('links the PDF in a new tab when the reader failed', () => {
    const { onOpen } = setup({ readerFailed: true });
    const link = screen.getByRole('link', { name: /^Rulebook, page 3: PDF/ });
    expect(link).toHaveAttribute('href', '/rules/x.pdf#page=3');
    expect(link).toHaveAttribute('target', '_blank');
    fireEvent.click(link);
    expect(onOpen).not.toHaveBeenCalled();
    expect(link).toHaveTextContent('PDF ↗');
  });

  it('asks how many are playing until a count is picked, and passes the pick on', () => {
    const { onPlayers } = setup({ players: null });
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^3/ }));
    expect(onPlayers).toHaveBeenCalledWith(3);
  });

  it('shows no count row without counts, and the level switch only where there are levels', () => {
    setup({ counts: null });
    expect(screen.queryByText('How many are playing?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Experienced' })).toBeNull();
  });

  it('draws the tutorial as a link under the choices, only for a game that has one', () => {
    setup({ tutorial: 'https://www.youtube.com/watch?v=x' });
    expect(screen.getByRole('link', { name: /Tutorial/ })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=x');
    cleanup();
    setup({});
    expect(screen.queryByRole('link', { name: /Tutorial/ })).toBeNull();
  });

  it('switches between New players and Experienced', () => {
    const onChange = vi.fn();
    setup({ levels: { experienced: false, onChange } });
    fireEvent.click(screen.getByRole('button', { name: 'Experienced' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('HowToPlay details', () => {
  it('draws a changing number blue, whole, however many digits, and bold words in the line’s own colour', () => {
    setup({
      lines: [
        { id: 'p', section: 'goal', text: '**First round.** Take 7.' },
        { id: 'q', section: 'goal', text: 'Take **12** cards and **3** more.' },
      ],
    });
    const marks = [...document.querySelectorAll('b')];
    expect(marks.map((b) => b.textContent)).toEqual(['First round.', '12', '3']);
    expect(marks.map((b) => b.classList.contains('text-blue'))).toEqual([false, true, true]);
  });

  it('numbers only the steps of a turn, and a chip only for a line with a page', () => {
    setup();
    const goal = within(screen.getByRole('region', { name: 'Goal' }));
    expect(goal.queryByText('1')).toBeNull();
    expect(goal.queryByRole('link')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'A turn' })).getAllByRole('link')).toHaveLength(2);
  });

  it('asks how many only until a count is picked', () => {
    setup({ players: 3 });
    expect(screen.queryByText('How many are playing?')).toBeNull();
  });

  it('offers both levels, and New players says not experienced', () => {
    const onChange = vi.fn();
    setup({ levels: { experienced: true, onChange } });
    fireEvent.click(screen.getByRole('button', { name: 'New players' }));
    expect(onChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: 'Experienced' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('HowToPlay, phases and lists', () => {
  it('heads a turn’s lines with their phase and numbers each phase from 1', () => {
    setup({
      lines: [
        { id: 'a', section: 'turn', text: 'Each round has two phases.' },
        { id: 'b', section: 'turn', text: 'Ready your cards.', phase: 'Upkeep' },
        { id: 'c', section: 'turn', text: 'Gain focus.', phase: 'Upkeep' },
        { id: 'd', section: 'turn', text: 'Draw a Mythos card.', phase: 'Mythos' },
      ],
    });
    const turn = within(screen.getByRole('region', { name: 'A turn' }));
    expect(turn.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Upkeep', 'Mythos']);
    expect(turn.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '1Each round has two phases.',
      '1Ready your cards.',
      '2Gain focus.',
      '1Draw a Mythos card.',
    ]);
  });

  it('draws a line’s steps numbered, its labels as a table of terms, and a counted number in them blue', () => {
    setup({
      lines: [
        { id: 'a', section: 'turn', text: 'Spawn a gate:\n1. Draw a gate.\n2. Advance doom.' },
        {
          id: 'b',
          section: 'forget',
          text: 'Monster types:\n- Normal: move 1 space.\n- Fast: move **2** spaces.',
        },
      ],
    });
    const steps = screen.getByText('Spawn a gate:').parentElement!.querySelector('ol')!;
    expect([...steps.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Draw a gate.', 'Advance doom.']);
    expect([...document.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Normal', 'Fast']);
    expect(screen.getByText('2', { selector: 'dd b' })).toHaveClass('text-blue');
  });

  it('rules a line between the rows of a table of labels, not above the first', () => {
    setup({ lines: [{ id: 'a', section: 'forget', text: 'Cases:\n- Pass: keep.\n- Fail: lose.' }] });
    const rows = [...document.querySelectorAll('dl > div')];
    expect(rows.map((r) => r.classList.contains('border-t'))).toEqual([false, true]);
  });

  it('draws the lines of a line that is no list as paragraphs under its first', () => {
    setup({ lines: [{ id: 'a', section: 'forget', text: 'First.\nSecond.\nThird.' }] });
    expect([...document.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Second.', 'Third.']);
    expect(document.querySelector('table')).toBeNull();
  });

  it('draws a "|" table with its headings, and bullets for a plain list', () => {
    setup({
      lines: [
        { id: 'a', section: 'forget', text: 'Outskirts limit:\n| Players | Limit |\n| 1 | 7 |' },
        { id: 'b', section: 'forget', text: 'Discard:\n- every Rumor\n- every Environment' },
      ],
    });
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Players', 'Limit']);
    expect(screen.getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', '7']);
    expect(screen.getByText('every Rumor').closest('ul')).toHaveClass('list-disc');
  });
});

describe('HowToPlay, Don’t forget by topic', () => {
  const forget = (id: string, phase: string, text = id): HowtoLine => ({ id, section: 'forget', phase, text });
  // Topics come in the order each first appears, though their lines aren't neighbors.
  const lines = [forget('a', 'Combat'), forget('b', 'Cards'), forget('c', 'Combat')];
  const topic = (name: RegExp) => screen.getByRole('button', { name });

  it('lists each topic with its count, and opens one at a time', () => {
    setup({ lines, topics: true });
    const region = within(screen.getByRole('region', { name: 'Don’t forget' }));
    expect(region.getAllByRole('button').map((b) => b.textContent)).toEqual(['Combat2 rules', 'Cards1 rule']);
    expect(screen.queryByRole('listitem')).toBeNull();
    fireEvent.click(topic(/^Combat/));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['a', 'c']);
    fireEvent.click(topic(/^Cards/));
    expect(topic(/^Combat/)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['b']);
    fireEvent.click(topic(/^Cards/));
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('stays a plain list otherwise, with no topic for a heading', () => {
    setup({ lines });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('heading', { name: 'Combat' })).toBeNull();
  });
});

describe('HowToPlay, house rules', () => {
  const house = [{ name: 'Split by cost', text: 'Sort the market.' }];

  it('start closed above the card’s sections', () => {
    setup({ house });
    const row = screen.getByRole('button', { name: /^House rules/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(row.compareDocumentPosition(screen.getByRole('heading', { name: 'Goal' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    fireEvent.click(row);
    expect(screen.getByText('Split by cost:').parentElement).toHaveTextContent('Split by cost: Sort the market.');
  });
});

describe('HowToPlay, with house rules', () => {
  const house = [{ name: 'Draw', text: 'Draw two.' }];

  it('leaves room under them only when no lines follow', () => {
    setup({ lines: [], house });
    expect(screen.getByRole('region', { name: 'House rules' })).toHaveClass('pb-4');
    cleanup();
    setup({ house });
    expect(screen.getByRole('region', { name: 'House rules' })).not.toHaveClass('pb-4');
  });

  it('keeps topic folding to the lines not to forget', () => {
    const lines: HowtoLine[] = [
      { id: 't', section: 'turn', text: 'Roll.', phase: 'Dice' },
      { id: 'f', section: 'forget', text: 'Pay.', phase: 'Coins' },
    ];
    setup({ lines, topics: true });
    expect(screen.getByRole('region', { name: 'A turn' }).querySelector('[aria-expanded]')).toBeNull();
  });
});
