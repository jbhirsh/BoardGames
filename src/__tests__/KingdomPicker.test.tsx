import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';
import { cardName, choice, choices, kingdomCard, kingdomCards, kingdomGroup } from './helpers/kingdom';

/** The picker and its picks. `base` leaves Intrigue out, as 26 cards draw in half the time of 52. */
function Harness({ start = [] as string[], base = false }) {
  const [picked, setPicked] = useState<string[]>(start);
  return <KingdomPicker expansion={!base} picked={picked} onChange={setPicked} />;
}

const cardNames = () => kingdomCards().map(cardName);
const setChip = (name: string) => within(kingdomGroup('Sets')).getByRole('button', { name });
const click = (el: HTMLElement) => fireEvent.click(el);
const chosen = () => kingdomCards().filter((b) => b.getAttribute('aria-pressed') === 'true').length;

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
    expect(chosen()).toBe(0);
  });

  it('picks and puts back a card on a tap, counting the picks', () => {
    render(<Harness base />);
    click(kingdomCard('Smithy'));
    click(kingdomCard('Village'));
    expect(kingdomCard('Smithy')).toHaveAttribute('aria-pressed', 'true');
    expect(chosen()).toBe(2);
    click(kingdomCard('Smithy'));
    expect(kingdomCard('Smithy')).toHaveAttribute('aria-pressed', 'false');
    expect(chosen()).toBe(1);
  });

  it('lets a ninth card in when picks from a set that is not shown fill the pad', () => {
    const onChange = vi.fn();
    const hidden = ['Mill', 'Duke', 'Pawn'];
    render(<KingdomPicker picked={[...hidden, 'Smithy']} onChange={onChange} />);
    click(kingdomCard('Village'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith([...hidden, 'Smithy', 'Village']);
  });

  it('refuses an 11th card with a dialog, and takes it once one is put back', () => {
    render(
      <Harness start={['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn']} />,
    );
    click(kingdomCard('Gardens'));
    expect(chosen()).toBe(10);
    expect(kingdomCard('Gardens')).toHaveAttribute('aria-pressed', 'false');
    const dialog = screen.getByRole('alertdialog', { name: "That's 10 cards" });
    expect(dialog).toHaveAttribute('tabindex', '-1');
    click(within(dialog).getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    click(kingdomCard('Pawn'));
    click(kingdomCard('Gardens'));
    expect(kingdomCard('Gardens')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('closes the 10-card dialog on Escape', () => {
    render(
      <Harness start={['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn']} />,
    );
    click(kingdomCard('Gardens'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('lists only the chosen cards, and says so when none are chosen', () => {
    const { rerender } = render(
      <KingdomPicker expansion picked={['Smithy', 'Village']} onChange={() => {}} onlyChosen />,
    );
    expect(cardNames()).toEqual(['Smithy', 'Village']);
    expect(screen.queryByText('Nothing chosen yet')).not.toBeInTheDocument();
    rerender(<KingdomPicker expansion picked={[]} onChange={() => {}} onlyChosen />);
    expect(screen.getByText('Nothing chosen yet')).toBeInTheDocument();
    rerender(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    expect(screen.queryByText('Nothing chosen yet')).not.toBeInTheDocument();
    expect(cardNames()).toHaveLength(52);
  });

  it('leaves out a set when its chip is turned off, and drops its picks', () => {
    render(<Harness start={['Smithy', 'Mill']} />);
    click(setChip('Intrigue'));
    expect(setChip('Intrigue')).toHaveAttribute('aria-pressed', 'false');
    expect(cardNames()).toHaveLength(26);
    expect(chosen()).toBe(1);
    click(setChip('Intrigue'));
    expect(cardNames()).toHaveLength(52);
    expect(kingdomCard('Mill')).toHaveAttribute('aria-pressed', 'false');
  });

  it('clears the picks and the Deal 10 highlight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
    render(<Harness base />);
    click(choice('Deal 10'));
    click(choices().getByRole('menuitem', { name: /Any cards/ }));
    expect(chosen()).toBe(10);
    expect(choice('Deal 10')).toHaveAttribute('aria-pressed', 'true');
    click(choice('Clear choices'));
    expect(chosen()).toBe(0);
    expect(choice('Deal 10')).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks on every tap of Deal 10, and deals any ten or ten spread over the costs', () => {
    render(<Harness base />);
    const random = choice('Deal 10');
    click(random);
    expect(choices().getByRole('menu', { name: 'Deal 10' })).toBeInTheDocument();
    click(choices().getByRole('menuitem', { name: /Even costs/ }));
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
    expect(chosen()).toBe(10);
    const costs = cardNames()
      .map((n, i) => ({
        n,
        picked: kingdomCards()[i]!.getAttribute('aria-pressed') === 'true',
      }))
      .filter((c) => c.picked);
    expect(costs).toHaveLength(10);
    click(random);
    expect(choices().getByRole('menu', { name: 'Deal 10' })).toBeInTheDocument();
  });

  it('drops the highlight when a card or a set is tapped after a deal', () => {
    render(<Harness base />);
    click(choice('Deal 10'));
    click(choices().getByRole('menuitem', { name: /Any cards/ }));
    click(kingdomCard('Smithy'));
    expect(choice('Deal 10')).toHaveAttribute('aria-pressed', 'false');
  });

  it('drops the highlight when the pad empties the picks, as New game does', () => {
    const { rerender } = render(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    click(choice('Deal 10'));
    click(choices().getByRole('menuitem', { name: /Any cards/ }));
    rerender(<KingdomPicker expansion picked={['Smithy']} onChange={() => {}} />);
    expect(choice('Deal 10')).toHaveAttribute('aria-pressed', 'true');
    rerender(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    expect(choice('Deal 10')).toHaveAttribute('aria-pressed', 'false');
  });

  it('sorts by the choice in the Sort menu, marking the current one', () => {
    render(<Harness />);
    click(choice('Sort'));
    const menu = choices().getByRole('menu', { name: 'Sort by' });
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((i) => i.textContent),
    ).toEqual(['Name A–Z', 'Most bonuses', 'Game', 'Cost, low to high']);
    expect(within(menu).getByRole('menuitemradio', { name: 'Name A–Z' })).toBeChecked();
    click(within(menu).getByRole('menuitemradio', { name: 'Cost, low to high' }));
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
    expect(cardNames().slice(0, 2)).toEqual(['Cellar', 'Chapel']);
    click(choice('Sort'));
    click(choices().getByRole('menuitemradio', { name: 'Most bonuses' }));
    expect(cardNames()[0]).toBe('Council Room');
  });

  /** Opens the Sort menu, and gives what it offers. */
  const sortChoices = () => {
    click(choice('Sort'));
    const menu = choices().getByRole('menu', { name: 'Sort by' });
    return within(menu)
      .getAllByRole('menuitemradio')
      .map((i) => i.textContent);
  };

  it('offers no Game in the Sort menu once Dominion is off, as one set is left', () => {
    render(<Harness />);
    click(setChip('Dominion'));
    expect(sortChoices()).not.toContain('Game');
  });

  it('moves into an opened menu on the chosen row, and along it with the arrows', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Sort' }));
    const rows = within(screen.getByRole('menu', { name: 'Sort by' })).getAllByRole('menuitemradio');
    expect(rows[0]).toHaveFocus();
    fireEvent.keyDown(rows[0], { key: 'ArrowDown' });
    expect(rows[1]).toHaveFocus();
    fireEvent.keyDown(rows[1], { key: 'ArrowUp' });
    fireEvent.keyDown(rows[0], { key: 'ArrowUp' });
    expect(rows.at(-1)).toHaveFocus();
  });

  it('offers Game in the Sort menu only while both sets show, and falls back to A–Z when it goes', () => {
    render(<Harness />);
    expect(sortChoices()).toContain('Game');
    click(choices().getByRole('menuitemradio', { name: 'Game' }));
    click(setChip('Intrigue'));
    expect(sortChoices()).toEqual(['Name A–Z', 'Most bonuses', 'Cost, low to high']);
    expect(choices().getByRole('menuitemradio', { name: 'Name A–Z' })).toBeChecked();
    click(choices().getByRole('menuitemradio', { name: 'Name A–Z' }));
    click(setChip('Intrigue'));
    expect(sortChoices()).toContain('Game');
  });

  it('closes a menu on Escape or a press elsewhere, and one opening closes the other', () => {
    render(<Harness base />);
    click(choice('Sort'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
    click(choice('Sort'));
    fireEvent.pointerDown(choice('Deal 10'));
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
    click(choice('Deal 10'));
    fireEvent.pointerDown(document.body);
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows the icons with their words, the icons alone, or the words alone', () => {
    render(<Harness base />);
    const words = 'Draw until you have 7 cards';
    const view = (name: string) => {
      click(choice('View'));
      click(choices().getByRole('menuitemradio', { name }));
    };
    // The menu says which is showing, and shuts when one is picked.
    click(choice('View'));
    const menu = choices().getByRole('menu', { name: 'Show cards as' });
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((r) => [r.textContent, r.getAttribute('aria-checked')]),
    ).toEqual([
      ['Icons', 'false'],
      ['Descriptions', 'false'],
      ['Icons + descriptions', 'true'],
    ]);
    click(within(menu).getByRole('menuitemradio', { name: 'Icons + descriptions' }));
    expect(choices().queryByRole('menu')).not.toBeInTheDocument();
    // It opens on the icons with their words.
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
    view('Icons');
    expect(choice('View')).toBeInTheDocument();
    click(choice('View'));
    const checked = choices().getByRole('menuitemradio', { name: 'Icons' });
    const other = choices().getByRole('menuitemradio', { name: 'Icons + descriptions' });
    expect(checked).toBeChecked();
    expect(checked).toHaveClass('bg-blue-bg');
    expect(checked.querySelector('svg')).not.toBeNull();
    expect(other).not.toBeChecked();
    expect(other).not.toHaveClass('bg-blue-bg');
    expect(other.querySelector('svg')).toBeNull();
    click(choices().getByRole('menuitemradio', { name: 'Icons' }));
    expect(screen.queryByText(words)).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
    view('Descriptions');
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: words })).not.toBeInTheDocument();
    // A card's note stays with its words.
    expect(kingdomCard('Harbinger')).toHaveTextContent('May put a discard on your deck');
    view('Icons + descriptions');
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
  });

  it("names a card's pills and marks an Attack and a cost", () => {
    render(<Harness />);
    const witch = kingdomCard('Witch');
    expect(within(witch).getByRole('img', { name: '+2 cards' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Other players: gain a Curse' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Attack' })).toBeInTheDocument();
    expect(within(witch).getByRole('img', { name: 'Costs 5 coins' })).toBeInTheDocument();
    // A note's word drawn as an icon stays for a screen reader.
    expect(within(kingdomCard('Courtyard')).getByText('card', { selector: '.sr-only' })).toBeInTheDocument();
  });

  it("is the base game alone, with no sets to choose between, outside Intrigue's page", () => {
    render(<KingdomPicker picked={['Cellar', 'Mill']} onChange={() => {}} />);
    expect(screen.queryByRole('group', { name: 'Sets' })).toBeNull();
    expect(kingdomCards()).toHaveLength(26);
    expect(chosen()).toBe(1);
  });
});

describe('Kingdom menus from the keyboard', () => {
  it('opens on the chosen row, or the first where a menu chooses nothing', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Sort' }));
    click(screen.getByRole('menuitemradio', { name: 'Cost, low to high' }));
    click(screen.getByRole('button', { name: 'Sort' }));
    expect(screen.getByRole('menuitemradio', { name: 'Cost, low to high' })).toHaveFocus();
    click(screen.getByRole('button', { name: 'Sort' }));
    click(screen.getByRole('button', { name: 'Deal 10' }));
    expect(screen.getAllByRole('menuitem')[0]).toHaveFocus();
  });

  it('takes the arrow keys, and leaves every other key alone', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Sort' }));
    const rows = screen.getAllByRole('menuitemradio');
    expect(fireEvent.keyDown(rows[0], { key: 'a' })).toBe(true);
    expect(rows[0]).toHaveFocus();
    expect(fireEvent.keyDown(rows[0], { key: 'ArrowDown' })).toBe(false);
    expect(rows[1]).toHaveFocus();
  });
});
