import { describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import ScoringRules from '../components/ScoringRules';
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';

describe('the Scoring Rules card', () => {
  const open = (text: string) => {
    render(
      <MemoryRouter>
        <ScoringRules lines={[{ text }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
  };

  it('draws what is between stars in blue, of any length, and the rest plain', () => {
    open('With **12** players, at least **3** right');
    const blue = screen.getAllByText(/^\d+$/, { selector: 'b' });
    expect(blue.map((b) => b.textContent)).toEqual(['12', '3']);
    blue.forEach((b) => expect(b).toHaveClass('text-blue'));
    expect(screen.getByText(/players, at least/)).toHaveTextContent('With 12 players, at least 3 right');
  });

  it('draws a rule’s table and its bold words', () => {
    open('**Majority.** Most tiles scores:\n| Place | Points |\n| 1st | 10 |');
    expect(screen.getByText('Majority.')).not.toHaveClass('text-blue');
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Place', 'Points']);
    expect(table.getAllByRole('cell').map((c) => c.textContent)).toEqual(['1st', '10']);
  });

  it('shows a line with no stars as it is', () => {
    open('Most cards wins');
    expect(screen.getByText('Most cards wins')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('draws nothing for no lines', () => {
    render(
      <MemoryRouter>
        <ScoringRules lines={[]} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('draws one chip for each page cited, each stacked chip as tall to tap as a lone one, sharing no tap', () => {
    const lines = [
      { text: 'Two sources', page: 3, quote: 'a', more: [{ page: 3, quote: 'b' }, { page: 5 }] },
      { text: 'One source', page: 4 },
    ];
    render(
      <MemoryRouter>
        <ScoringRules lines={lines} slug="azul" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    const [many, one] = screen.getAllByRole('listitem');
    const chips = within(many).getAllByRole('link');
    expect(chips.map((c) => c.textContent)).toEqual(['Rulebook, p.3', 'Rulebook, p.5']);
    chips.forEach((c) => {
      expect(c).toHaveClass('h-11');
      expect(c).not.toHaveClass('max-sm:after:absolute');
    });
    expect(within(one).getByRole('link')).toHaveClass('h-11');
  });

  /** The card opened over a page that keeps the history state a chip's tap leaves for the reader. */
  const openedFor = (lines: RuleLine[], slug: string) => {
    let state: unknown;
    const Where = () => {
      const at: { state: unknown } = useLocation();
      state = at.state;
      return null;
    };
    render(
      <MemoryRouter>
        <ScoringRules lines={lines} slug={slug} />
        <Where />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    return () => state;
  };

  it('carries every passage of a page to the reader from its one chip', () => {
    const state = openedFor([{ text: 'Two', page: 3, quote: 'a', more: [{ page: 3, quote: 'b' }] }], 'azul');
    fireEvent.click(screen.getByRole('link'));
    expect(state()).toMatchObject({ quote: 'a', more: [{ quote: 'b' }] });
  });

  it('draws no chip column for a rule with no page, or when the card has no slug', () => {
    render(
      <MemoryRouter>
        <ScoringRules lines={[{ text: 'Bare' }, { text: 'Cited', page: 2 }]} slug="azul" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    const [bare, cited] = screen.getAllByRole('listitem');
    expect(bare.querySelector('.flex-col')).toBeNull();
    expect(within(cited).getAllByRole('link')).toHaveLength(1);
    cleanup();
    render(
      <MemoryRouter>
        <ScoringRules lines={[{ text: 'Cited', page: 2 }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('names both pages of a quote a page break cuts, and carries the second to the reader', () => {
    const state = openedFor(
      [{ text: 'Guard a village', page: 9, endPage: 10, quote: 'Every knight guards.' }],
      'catan',
    );
    const chip = screen.getByRole('link', { name: 'Rulebook, pages 9 to 10' });
    expect(chip).toHaveAttribute('href', '/rules/catan?page=9');
    expect(within(chip).getByText('pp. 9–10')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(chip);
    expect(state()).toMatchObject({ quote: 'Every knight guards.', endPage: 10 });
  });
});

describe('the groups in the Scoring Rules card', () => {
  const group = (name: string) => screen.getByRole('heading', { name }).parentElement!;
  const rules = (el: HTMLElement) =>
    within(el)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
  const show = (lines: RuleLine[], fields?: PadField[]) => {
    render(
      <MemoryRouter>
        <ScoringRules lines={lines} fields={fields} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
  };

  it('are each under a heading, how the game ends first', () => {
    show([
      { text: 'Score a card a point' },
      { text: 'A player has 6 tokens', outcome: 'win' },
      { text: 'The deck runs out', outcome: 'neither' },
      { text: 'A second way', outcome: 'win' },
    ]);
    expect(screen.getAllByRole('heading').map((h) => h.textContent.trim())).toEqual([
      'The game ends when',
      'You win when',
      'Scoring',
    ]);
    expect(rules(group('You win when'))).toEqual(['A player has 6 tokens', 'A second way']);
  });

  it('have no heading when the card’s title says it all', () => {
    show([{ text: 'Score a card a point' }]);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('listitem')).toHaveTextContent('Score a card a point');
  });

  it('show a row’s picture, the rows a topic covers and what is optional', () => {
    show(
      [
        { text: 'Science: each gear scores.' },
        { text: 'Science: a set is 7.' },
        { text: 'Optional rule: a coin is 1.' },
      ],
      [
        { id: 'gear', label: 'Gears', input: 'number', rule: /gear/, icon: { picture: 'science-gear' } },
        { id: 'set', label: 'Sets', input: 'number', rule: /set/ },
        { id: 'coin', label: 'Coins', input: 'number', rule: /coin/ },
      ],
    );
    const science = group('Science Gears, Sets');
    expect(rules(science)).toEqual(['Each gear scores.', 'A set is 7.']);
    expect(within(science).getByText('Gears, Sets')).toHaveClass('block');
    // One picture's space, for the one row with a picture.
    expect(within(science).getByRole('heading').querySelectorAll('.size-7')).toHaveLength(1);
    expect(rules(group('Coins optional'))).toEqual(['A coin is 1.']);
    const coins = within(group('Coins optional')).getByRole('heading');
    // Its words alone: no space for a picture, and no line for a topic's rows.
    expect(coins.children).toHaveLength(1);
    expect(coins.querySelector('.block')).toBeNull();
  });
});
