import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import HowToPlay from '../components/HowToPlay';
import RulesChatProvider, { RulesChatPanel, RulesChatToggle } from '../components/RulesChat';
import type { HowtoLine } from '../data/gameCards';

const LINES: HowtoLine[] = [
  { id: 'a', section: 'goal', text: 'Reach 10 points first.', counted: false },
  { id: 'b', section: 'turn', text: 'Roll the dice.', counted: false, page: 3, quote: 'Roll.' },
  { id: 'c', section: 'turn', text: 'With **4** players, pair up.', counted: true, page: 4 },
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
  it('draws a chip for each, 32px tall, and opens the reader on the one pressed', () => {
    const more = [{ page: 5, quote: 'Second.' }];
    const lines: HowtoLine[] = [
      { id: 'a', section: 'turn', text: 'Roll.', counted: false, page: 3, quote: 'First.', more },
      { id: 'b', section: 'turn', text: 'Move.', counted: false, page: 8 },
    ];
    const { onOpen } = setup({ lines });
    const [first, second] = screen.getAllByRole('link', { name: /^Rulebook, p\.[35]$/ });
    expect(first).toHaveClass('h-8');
    expect(second).toHaveClass('h-8');
    expect(screen.getByRole('link', { name: 'Rulebook, p.8' })).toHaveClass('h-11');
    fireEvent.click(second!);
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

  it('switches between New players and Experienced', () => {
    const onChange = vi.fn();
    setup({ levels: { experienced: false, onChange } });
    fireEvent.click(screen.getByRole('button', { name: 'Experienced' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('HowToPlay details', () => {
  it('draws only a counted line’s numbers blue, whole, however many digits', () => {
    setup({
      lines: [
        { id: 'p', section: 'goal', text: 'Plain **7** stays.', counted: false },
        { id: 'q', section: 'goal', text: 'Take **12** cards and **3** more.', counted: true },
      ],
    });
    expect(screen.getByText('Plain **7** stays.')).toBeInTheDocument();
    expect([...document.querySelectorAll('b')].map((b) => b.textContent)).toEqual(['12', '3']);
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

describe('the Rule Helper tabs', () => {
  it('opens on How to play, and Ask shows the chat while keeping the card', () => {
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" howto={<p>The card</p>} />
      </RulesChatProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^rule helper$/i }));
    expect(screen.getByText('The card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    expect(screen.queryByText('The card')).toBeNull();
    expect(screen.getByPlaceholderText('Ask a rules question...')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
    expect(screen.getByText('The card')).toBeInTheDocument();
  });
});
