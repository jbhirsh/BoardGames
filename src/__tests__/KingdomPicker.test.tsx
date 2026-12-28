import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import KingdomPicker from '../components/KingdomPicker';

/** The picker and its picks. `base` leaves Intrigue out, as 26 cards draw in half the time of 52. */
function Harness({ start = [] as string[], base = false }) {
  const [picked, setPicked] = useState<string[]>(start);
  return <KingdomPicker expansion={!base} picked={picked} onChange={setPicked} />;
}

const cardNames = () =>
  within(screen.getByRole('group', { name: 'Cards' }))
    .getAllByRole('button')
    .map((b) => b.querySelector('span')!.firstChild!.textContent);
// A plain name is matched against each card's own title. A role query works out every button's name
// across 52 cards, which is the slow part.
const card = (name: RegExp | string) =>
  typeof name === 'string'
    ? within(screen.getByRole('group', { name: 'Cards', hidden: true }))
        .getAllByRole('button', { hidden: true })
        .find((b) => b.querySelector('span')!.firstChild!.textContent === name)!
    : screen.getByRole('button', { name, hidden: true });
const click = (el: HTMLElement) => fireEvent.click(el);
const chosen = () =>
  within(screen.getByRole('group', { name: 'Cards', hidden: true }))
    .getAllByRole('button', { hidden: true })
    .filter((b) => b.getAttribute('aria-pressed') === 'true').length;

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
    click(card('Smithy'));
    click(card('Village'));
    expect(card('Smithy')).toHaveAttribute('aria-pressed', 'true');
    expect(chosen()).toBe(2);
    click(card('Smithy'));
    expect(card('Smithy')).toHaveAttribute('aria-pressed', 'false');
    expect(chosen()).toBe(1);
  });

  it('lets a ninth card in when picks from a set that is not shown fill the pad', () => {
    const onChange = vi.fn();
    const hidden = ['Mill', 'Duke', 'Pawn'];
    render(<KingdomPicker picked={[...hidden, 'Smithy']} onChange={onChange} />);
    click(card('Village'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith([...hidden, 'Smithy', 'Village']);
  });

  it('refuses an 11th card with a dialog, and takes it once one is put back', () => {
    render(
      <Harness start={['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn']} />,
    );
    click(card('Gardens'));
    expect(chosen()).toBe(10);
    expect(card('Gardens')).toHaveAttribute('aria-pressed', 'false');
    const dialog = screen.getByRole('alertdialog', { name: "That's 10 cards" });
    expect(dialog).toHaveAttribute('tabindex', '-1');
    click(within(dialog).getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    click(card('Pawn'));
    click(card('Gardens'));
    expect(card('Gardens')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('closes the 10-card dialog on Escape', () => {
    render(
      <Harness start={['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn']} />,
    );
    click(card('Gardens'));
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
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(screen.getByRole('button', { name: 'Intrigue' })).toHaveAttribute('aria-pressed', 'false');
    expect(cardNames()).toHaveLength(26);
    expect(chosen()).toBe(1);
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(cardNames()).toHaveLength(52);
    expect(card('Mill')).toHaveAttribute('aria-pressed', 'false');
  });

  it('clears the picks and the Deal 10 highlight', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
    render(<Harness base />);
    click(screen.getByRole('button', { name: 'Deal 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    expect(chosen()).toBe(10);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'true');
    click(screen.getByRole('button', { name: 'Clear choices' }));
    expect(chosen()).toBe(0);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks on every tap of Deal 10, and deals any ten or ten spread over the costs', () => {
    render(<Harness base />);
    const random = screen.getByRole('button', { name: 'Deal 10' });
    click(random);
    expect(screen.getByRole('menu', { name: 'Deal 10' })).toBeInTheDocument();
    click(screen.getByRole('menuitem', { name: /Even costs/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(chosen()).toBe(10);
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
    expect(screen.getByRole('menu', { name: 'Deal 10' })).toBeInTheDocument();
  });

  it('drops the highlight when a card or a set is tapped after a deal', () => {
    render(<Harness base />);
    click(screen.getByRole('button', { name: 'Deal 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    click(card('Smithy'));
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('drops the highlight when the pad empties the picks, as New game does', () => {
    const { rerender } = render(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    click(screen.getByRole('button', { name: 'Deal 10' }));
    click(screen.getByRole('menuitem', { name: /Any cards/ }));
    rerender(<KingdomPicker expansion picked={['Smithy']} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'true');
    rerender(<KingdomPicker expansion picked={[]} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Deal 10' })).toHaveAttribute('aria-pressed', 'false');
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

  /** Opens the Sort menu, and gives what it offers. */
  const sortChoices = () => {
    click(screen.getByRole('button', { name: 'Sort' }));
    const menu = screen.getByRole('menu', { name: 'Sort by' });
    return within(menu)
      .getAllByRole('menuitemradio')
      .map((i) => i.textContent);
  };

  it('offers no Game in the Sort menu once Dominion is off, as one set is left', () => {
    render(<Harness />);
    click(screen.getByRole('button', { name: 'Dominion' }));
    expect(sortChoices()).not.toContain('Game');
  });

  it('offers Game in the Sort menu only while both sets show, and falls back to A–Z when it goes', () => {
    render(<Harness />);
    expect(sortChoices()).toContain('Game');
    click(screen.getByRole('menuitemradio', { name: 'Game' }));
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(sortChoices()).toEqual(['Name A–Z', 'Most bonuses', 'Cost, low to high']);
    expect(screen.getByRole('menuitemradio', { name: 'Name A–Z' })).toBeChecked();
    click(screen.getByRole('menuitemradio', { name: 'Name A–Z' }));
    click(screen.getByRole('button', { name: 'Intrigue' }));
    expect(sortChoices()).toContain('Game');
  });

  it('closes a menu on Escape or a press elsewhere, and one opening closes the other', () => {
    render(<Harness base />);
    click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    click(screen.getByRole('button', { name: 'Sort' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Deal 10' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    click(screen.getByRole('button', { name: 'Deal 10' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows the icons with their words, the icons alone, or the words alone', () => {
    render(<Harness base />);
    const words = 'Draw until you have 7 cards';
    const view = (name: string) => {
      click(screen.getByRole('button', { name: 'View' }));
      click(screen.getByRole('menuitemradio', { name }));
    };
    // The menu says which is showing, and shuts when one is picked.
    click(screen.getByRole('button', { name: 'View' }));
    const menu = screen.getByRole('menu', { name: 'Show cards as' });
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
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // It opens on the icons with their words.
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
    view('Icons');
    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument();
    click(screen.getByRole('button', { name: 'View' }));
    const checked = screen.getByRole('menuitemradio', { name: 'Icons' });
    const other = screen.getByRole('menuitemradio', { name: 'Icons + descriptions' });
    expect(checked).toBeChecked();
    expect(checked).toHaveClass('bg-blue-bg');
    expect(checked.querySelector('svg')).not.toBeNull();
    expect(other).not.toBeChecked();
    expect(other).not.toHaveClass('bg-blue-bg');
    expect(other.querySelector('svg')).toBeNull();
    click(screen.getByRole('menuitemradio', { name: 'Icons' }));
    expect(screen.queryByText(words)).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
    view('Descriptions');
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: words })).not.toBeInTheDocument();
    // A card's note stays with its words.
    expect(screen.getByRole('button', { name: /^Harbinger/ })).toHaveTextContent('May put a discard on your deck');
    view('Icons + descriptions');
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: words })).not.toHaveLength(0);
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

  it("is the base game alone, with no sets to choose between, outside Intrigue's page", () => {
    render(<KingdomPicker picked={['Cellar', 'Mill']} onChange={() => {}} />);
    expect(screen.queryByRole('group', { name: 'Sets' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Cards' }).querySelectorAll('button')).toHaveLength(26);
    expect(chosen()).toBe(1);
  });
});
