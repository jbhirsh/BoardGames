import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';

function Harness({ start = [] as string[] }) {
  const [picked, setPicked] = useState<string[]>(start);
  return <KingdomPicker picked={picked} onChange={setPicked} />;
}

const cardNames = () =>
  within(screen.getByRole('group', { name: 'Cards' }))
    .getAllByRole('button')
    .map((b) => b.querySelector('span')!.firstChild!.textContent);
const card = (name: RegExp | string) =>
  screen.getByRole('button', { name: typeof name === 'string' ? (label: string) => label.startsWith(name) : name });
const click = (el: HTMLElement) => fireEvent.click(el);
const count = () => screen.getByText(/ of 10$/).textContent;

// jsdom draws nothing, so a range has no size; the long description fits its sentences to it.
beforeAll(() => {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 50, 10);
});
afterEach(() => vi.restoreAllMocks());

describe('Kingdom picker', () => {
  it('lists all 52 cards from A to Z, with none picked', () => {
    render(<Harness />);
    const names = cardNames();
    expect(names).toHaveLength(52);
    expect(names.slice(0, 3)).toEqual(['Artisan', 'Bandit', 'Baron']);
    expect(count()).toBe('0 of 10');
  });

  it('picks and puts back a card on a tap, counting the picks', () => {
    render(<Harness />);
    click(card('Smithy'));
    click(card('Village'));
    expect(card('Smithy')).toHaveAttribute('aria-pressed', 'true');
    expect(count()).toBe('2 of 10');
    click(card('Smithy'));
    expect(card('Smithy')).toHaveAttribute('aria-pressed', 'false');
    expect(count()).toBe('1 of 10');
  });

  it('lets a table pick more or fewer than ten', () => {
    render(
      <Harness start={['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn']} />,
    );
    click(card('Gardens'));
    expect(count()).toBe('11 of 10');
  });

  it('leaves out a set when its chip is turned off, and drops its picks', () => {
    render(<Harness start={['Smithy', 'Mill']} />);
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(screen.getByRole('button', { name: 'Intrigue' })).toHaveAttribute('aria-pressed', 'false');
    expect(cardNames()).toHaveLength(26);
    expect(count()).toBe('1 of 10');
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(cardNames()).toHaveLength(52);
    expect(card('Mill')).toHaveAttribute('aria-pressed', 'false');
  });

  it('clears the picks and the Random 10 highlight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Random 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    expect(count()).toBe('10 of 10');
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'true');
    click(screen.getByRole('button', { name: 'Clear choices' }));
    expect(count()).toBe('0 of 10');
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks on every tap of Random 10, and deals any ten or ten spread over the costs', () => {
    render(<Harness />);
    const random = screen.getByRole('button', { name: 'Random 10' });
    click(random);
    expect(screen.getByRole('menu', { name: 'Random 10' })).toBeInTheDocument();
    click(screen.getByRole('menuitem', { name: /Even costs/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(count()).toBe('10 of 10');
    const costs = cardNames()
      .map((n, i) => ({
        n,
        picked:
          within(screen.getByRole('group', { name: 'Cards' }))
            .getAllByRole('button')
            [i]!.getAttribute('aria-pressed') === 'true',
      }))
      .filter((c) => c.picked);
    expect(costs).toHaveLength(10);
    click(random);
    expect(screen.getByRole('menu', { name: 'Random 10' })).toBeInTheDocument();
  });

  it('drops the highlight when a card or a set is tapped after a deal', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Random 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    click(card('Smithy'));
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('drops the highlight when the pad empties the picks, as New game does', () => {
    const { rerender } = render(<KingdomPicker picked={[]} onChange={() => {}} />);
    click(screen.getByRole('button', { name: 'Random 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    rerender(<KingdomPicker picked={['Smithy']} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'true');
    rerender(<KingdomPicker picked={[]} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Random 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('sorts by the choice in the Sort menu, marking the current one', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Sort' }));
    const menu = screen.getByRole('menu', { name: 'Sort by' });
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((i) => i.textContent),
    ).toEqual(['Name A–Z', 'Most bonuses', 'Game', 'Cost, low to high']);
    expect(within(menu).getByRole('menuitemradio', { name: 'Name A–Z' })).toBeChecked();
    click(within(menu).getByRole('menuitemradio', { name: 'Cost, low to high' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(cardNames().slice(0, 2)).toEqual(['Cellar', 'Chapel']);
    click(screen.getByRole('button', { name: 'Sort' }));
    click(screen.getByRole('menuitemradio', { name: 'Most bonuses' }));
    expect(cardNames()[0]).toBe('Council Room');
  });

  it('closes a menu on Escape or a press elsewhere, and one opening closes the other', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Random 10' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    click(screen.getByRole('button', { name: 'Random 10' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('switches between the short and the long descriptions', () => {
    render(<Harness />);
    const toggle = screen.getByRole('button', { name: 'Long description' });
    expect(screen.queryByText('Draw until you have 7 cards')).not.toBeInTheDocument();
    click(toggle);
    expect(screen.getByText('Draw until you have 7 cards')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Short description' })).toBeInTheDocument();
    click(screen.getByRole('button', { name: 'Short description' }));
    expect(screen.queryByText('Draw until you have 7 cards')).not.toBeInTheDocument();
  });

  it("names a card's pills and marks an Attack and a cost", () => {
    render(<Harness />);
    const witch = card('Witch');
    expect(within(witch).getByRole('img', { name: '+2 cards' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Other players: gain a Curse' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Attack' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Costs 5 coins' })).toBeInTheDocument();
    // A note's word drawn as an icon stays for a screen reader.
    expect(within(card('Courtyard')).getByText('card', { selector: '.sr-only' })).toBeInTheDocument();
  });
});
