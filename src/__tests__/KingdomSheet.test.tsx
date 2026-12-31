import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import KingdomSheet from '../components/KingdomSheet';
import { stubGraphql } from './helpers/graphqlFetch';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import {
  cardName,
  choice,
  choices,
  hand,
  heldCard,
  kingdomCard,
  kingdomCards,
  kingdomGroup,
  onlyChosen,
} from './helpers/kingdom';

const TEN = ['Smithy', 'Village', 'Market', 'Cellar', 'Mill', 'Moat', 'Witch', 'Bridge', 'Duke', 'Pawn'];
const click = (el: HTMLElement) => fireEvent.click(el);
const sheet = () => screen.getByRole('dialog', { name: 'Kingdom cards' });
const setChip = (name: string) => within(kingdomGroup('Sets')).getByRole('button', { name });
const pick = (menu: string, item: string | RegExp) => {
  click(choice(menu));
  click(choices().getByRole(menu === 'Deal 10' ? 'menuitem' : 'menuitemradio', { name: item }));
};
const chosen = () =>
  kingdomCards()
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map(cardName);

/** The pop-up with its picks. `base` leaves Intrigue out, as 26 cards draw in half the time of 52. */
function open(start: string[] = [], { base = true } = {}) {
  const onClose = vi.fn();
  const saved = vi.fn();
  function Page() {
    const [picked, setPicked] = useState(start);
    return (
      <KingdomSheet
        title="Kingdom cards"
        picked={picked}
        expansion={!base}
        onChange={(names) => {
          saved(names);
          setPicked(names);
        }}
        onClose={onClose}
      />
    );
  }
  render(<Page />);
  return { onClose, saved };
}

/** A transform's place across, in px: jsdom rounds the rest of it. */
const across = (transform: string) => Number(/calc\((-?[\d.]+) /.exec(transform)![1]);
/** jsdom has no `animate`: each call is a card's name, and the places across it slides between. */
const slides = vi.fn<(name: string, from: number, to: number, ms: number) => void>();

beforeEach(() => {
  slides.mockClear();
  Element.prototype.animate = function (this: Element, frames, options) {
    const [from, to] = (frames as { transform: string[] }).transform;
    slides(
      this.querySelector('button')!.getAttribute('aria-label')!.slice(8),
      across(from),
      across(to),
      (options as KeyframeAnimationOptions).duration as number,
    );
    return {} as Animation;
  };
  stubGraphql({ KingdomPictures: () => ({ kingdomPictures: [] }) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the cards to choose from', () => {
  it('are all 52 from A to Z on Intrigue’s page, each saying its cost and what it does', () => {
    open([], { base: false });
    expect(kingdomCards()).toHaveLength(52);
    expect(kingdomCards().slice(0, 3).map(cardName)).toEqual(['Artisan', 'Bandit', 'Baron']);
    expect(kingdomCard('Witch')).toHaveAccessibleName('Witch, costs 5. +2 cards. Attack: other players gain a Curse');
    expect(chosen()).toEqual([]);
  });

  it('are the base game’s alone elsewhere, with no sets to choose between', () => {
    open(['Cellar', 'Mill']);
    expect(screen.queryByRole('group', { name: 'Sets' })).toBeNull();
    expect(kingdomCards()).toHaveLength(26);
    expect(chosen()).toEqual(['Cellar']);
    // Mill stays with the game, and out of the count and the hand.
    expect(onlyChosen(sheet())).toHaveTextContent('1 of 10');
    expect(hand()).toEqual(['Cellar']);
  });

  it('are picked and put back on a tap, and counted', () => {
    const { saved } = open(['Mill']);
    click(kingdomCard('Smithy'));
    expect(saved).toHaveBeenLastCalledWith(['Mill', 'Smithy']);
    expect(chosen()).toEqual(['Smithy']);
    expect(kingdomCard('Smithy').querySelector('svg')).not.toBeNull();
    expect(kingdomCard('Village').querySelector('svg')).toBeNull();
    expect(within(sheet()).getByRole('status')).toHaveTextContent('1 of 10 chosen');
    click(kingdomCard('Smithy'));
    expect(saved).toHaveBeenLastCalledWith(['Mill']);
    expect(chosen()).toEqual([]);
  });

  it('refuse an 11th with a word that goes by itself, and take it once one is out', () => {
    vi.useFakeTimers();
    const { saved } = open(TEN, { base: false });
    const word = 'You have 10. Take one out to add another.';
    expect(screen.queryByRole('alert')).toBeNull();
    click(kingdomCard('Gardens'));
    expect(screen.getByRole('alert')).toHaveTextContent(word);
    expect(saved).not.toHaveBeenCalled();
    // Another tap starts the wait again.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    click(kingdomCard('Gardens'));
    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    click(kingdomCard('Gardens'));
    click(kingdomCard('Pawn'));
    expect(screen.queryByRole('alert')).toBeNull();
    click(kingdomCard('Gardens'));
    expect(chosen()).toContain('Gardens');
  });

  it('are the chosen ones alone on a tap of the count, or a word when there are none', () => {
    const { saved } = open(['Smithy', 'Village']);
    expect(onlyChosen(sheet())).toHaveAttribute('aria-pressed', 'false');
    click(onlyChosen(sheet()));
    expect(onlyChosen(sheet())).toHaveAttribute('aria-pressed', 'true');
    expect(kingdomCards().map(cardName)).toEqual(['Smithy', 'Village']);
    expect(screen.queryByText('Nothing chosen yet')).toBeNull();
    click(choice('Clear choices'));
    expect(saved).toHaveBeenLastCalledWith([]);
    expect(screen.getByText('Nothing chosen yet')).toBeInTheDocument();
    click(onlyChosen(sheet()));
    expect(screen.queryByText('Nothing chosen yet')).toBeNull();
    expect(kingdomCards()).toHaveLength(26);
  });

  it('leave with their set when its chip is turned off, picks and all', () => {
    const { saved } = open(['Smithy', 'Mill'], { base: false });
    click(setChip('Intrigue'));
    expect(setChip('Intrigue')).toHaveAttribute('aria-pressed', 'false');
    expect(kingdomCards()).toHaveLength(26);
    expect(saved).toHaveBeenLastCalledWith(['Smithy']);
    click(setChip('Intrigue'));
    expect(kingdomCards()).toHaveLength(52);
    expect(chosen()).toEqual(['Smithy']);
    click(setChip('Dominion'));
    expect(kingdomCards().map(cardName)).not.toContain('Smithy');
  });

  it('are larger when asked', () => {
    open();
    expect(kingdomGroup('Cards')).toHaveClass('grid-cols-3');
    click(choice('Size'));
    const [small, large] = ['Small cards', 'Large cards'].map((name) => choices().getByRole('menuitemradio', { name }));
    expect(small).toBeChecked();
    expect(small.querySelector('svg')).not.toBeNull();
    expect(large).not.toBeChecked();
    expect(large.querySelector('svg')).toBeNull();
    click(choices().getByRole('menuitemradio', { name: 'Large cards' }));
    expect(choices().queryByRole('menu')).toBeNull();
    expect(kingdomGroup('Cards')).toHaveClass('grid-cols-2');
  });
});

describe('a deal', () => {
  it('asks each time, and gives any ten or ten spread over the costs', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    open();
    pick('Deal 10', /Any cards/);
    expect(choices().queryByRole('menu')).toBeNull();
    const any = chosen();
    expect(any).toHaveLength(10);
    pick('Deal 10', /Even costs/);
    expect(chosen()).toHaveLength(10);
    expect(chosen()).not.toEqual(any);
  });
});

describe('Sort', () => {
  const PICKS = ['Witch', 'Cellar', 'Nobles', 'Village'];

  it('orders the list and the hand alike, from left to right', () => {
    open(PICKS, { base: false });
    expect(hand()).toEqual(['Cellar', 'Nobles', 'Village', 'Witch']);
    pick('Sort', 'Cost, low to high');
    expect(kingdomCards().slice(0, 2).map(cardName)).toEqual(['Cellar', 'Chapel']);
    expect(hand()).toEqual(['Cellar', 'Village', 'Witch', 'Nobles']);
  });

  it('sorts a new pick into its place, and ticks the sort in use', () => {
    open(PICKS, { base: false });
    pick('Sort', 'Most bonuses');
    expect(cardName(kingdomCards()[0])).toBe('Council Room');
    expect(hand()).toEqual(['Nobles', 'Village', 'Witch', 'Cellar']);
    click(kingdomCard('Festival'));
    expect(hand()).toEqual(['Festival', 'Nobles', 'Village', 'Witch', 'Cellar']);
    click(choice('Sort'));
    expect(choices().getByRole('menuitemradio', { name: 'Most bonuses' })).toBeChecked();
    expect(choices().getByRole('menuitemradio', { name: 'Game' })).not.toBeChecked();
  });

  it('offers Game only while both sets show, and is A to Z without it', () => {
    open([], { base: false });
    pick('Sort', 'Game');
    click(setChip('Intrigue'));
    click(choice('Sort'));
    expect(
      choices()
        .getAllByRole('menuitemradio')
        .map((i) => i.textContent),
    ).toEqual(['Name A–Z', 'Most bonuses', 'Cost, low to high']);
    expect(choices().getByRole('menuitemradio', { name: 'Name A–Z' })).toBeChecked();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(choices().queryByRole('menu')).toBeNull();
  });
});

describe('a menu', () => {
  const menu = () => choices().getByRole('menu');

  it('opens on the chosen row, or the first where nothing is chosen', () => {
    open();
    pick('Sort', 'Cost, low to high');
    click(choice('Sort'));
    expect(choices().getByRole('menuitemradio', { name: 'Cost, low to high' })).toHaveFocus();
    expect(menu()).toHaveAttribute('tabindex', '-1');
    expect(menu()).toHaveClass('left-0');
    click(choice('Sort'));
    click(choice('Deal 10'));
    expect(choices().getAllByRole('menuitem')[0]).toHaveFocus();
    // The last ones open leftward, or they would leave the screen.
    expect(menu()).toHaveClass('right-0');
  });

  it('moves with the arrow keys, and leaves every other key alone', () => {
    open();
    click(choice('Sort'));
    const rows = choices().getAllByRole('menuitemradio');
    expect(fireEvent.keyDown(rows[0], { key: 'a' })).toBe(true);
    expect(rows[0]).toHaveFocus();
    expect(fireEvent.keyDown(rows[0], { key: 'ArrowDown' })).toBe(false);
    expect(rows[1]).toHaveFocus();
  });
});

describe('the hand', () => {
  /** jsdom has no pointer events of its own, so the kind of pointer is set by hand. */
  const point = (name: string, pointerType: string) => {
    const enter = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(enter, 'pointerType', { value: pointerType });
    fireEvent(heldCard(name).frame, enter);
  };
  const minus = () =>
    within(kingdomGroup('Your Kingdom'))
      .queryAllByRole('button', { name: /^Remove / })
      .map((b) => b.getAttribute('aria-label'));

  it('is only there once a card is chosen', () => {
    open();
    expect(kingdomGroup('Your Kingdom')).toBeNull();
    click(kingdomCard('Smithy'));
    expect(hand()).toEqual(['Smithy']);
  });

  it('shows the card a mouse points at whole, with a minus that takes it out', () => {
    open(['Smithy', 'Village', 'Market', 'Cellar']);
    const before = heldCard('Village').frame.style.transform;
    point('Market', 'mouse');
    expect(minus()).toEqual(['Remove Market']);
    expect(heldCard('Market').frame.style.transform).toContain('rotate(0deg)');
    expect(heldCard('Village').frame.style.transform).not.toBe(before);
    fireEvent.pointerLeave(kingdomGroup('Your Kingdom'));
    expect(minus()).toEqual([]);
    expect(heldCard('Village').frame.style.transform).toBe(before);
    point('Market', 'mouse');
    click(screen.getByRole('button', { name: 'Remove Market' }));
    expect(hand()).toEqual(['Cellar', 'Smithy', 'Village']);
    expect(minus()).toEqual([]);
  });

  it('keeps the place a card lay in under the pointer once it stands', () => {
    open(['Smithy', 'Village', 'Market']);
    const under = () => heldCard('Market').button.firstElementChild as HTMLElement;
    expect(under().style.transform).toBe('');
    point('Market', 'mouse');
    expect(under().style.transform).toMatch(/^translate\(calc\(0 \* .*, 1\.\d+px\) rotate\(-5deg\)$/);
    expect((heldCard('Smithy').button.firstElementChild as HTMLElement).style.transform).toBe('');
  });

  it('lies in the list’s order, one over the last, which is the order Tab goes in', () => {
    open(['Witch', 'Cellar', 'Village']);
    pick('Sort', 'Cost, low to high');
    pick('Sort', 'Most bonuses');
    expect(hand()).toEqual(['Village', 'Witch', 'Cellar']);
    const looks = [...kingdomGroup('Your Kingdom').querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(looks).toEqual(['Look at Village', 'Look at Witch', 'Look at Cellar']);
    const heights = () => hand().map((name) => heldCard(name).frame.style.zIndex);
    expect(heights()).toEqual(['1', '2', '3']);
    // The sheet's color lies behind each, kept from A to Z in the page so that it slides.
    const behind = [...kingdomGroup('Your Kingdom').querySelectorAll<HTMLElement>(':scope > span')];
    expect(behind.map((s) => s.style.transform)).toEqual(
      ['Cellar', 'Village', 'Witch'].map((name) => heldCard(name).frame.style.transform),
    );
    point('Village', 'mouse');
    expect(heights()).toEqual(['4', '2', '3']);
  });

  it('slides each card to its new place at a sort, and leaves the rest to the styles', () => {
    open(['Witch', 'Cellar', 'Village']);
    const place = (name: string) => across(heldCard(name).frame.style.transform);
    const before = ['Cellar', 'Village', 'Witch'].map((name) => [name, place(name)] as const);
    pick('Sort', 'Most bonuses');
    expect(slides.mock.calls).toEqual(
      expect.arrayContaining(before.map(([name, from]) => [name, from, place(name), 250])),
    );
    expect(slides).toHaveBeenCalledTimes(3);
    // One more, one fewer, or one standing up reorders nothing.
    click(kingdomCard('Moat'));
    point('Village', 'mouse');
    click(kingdomCard('Witch'));
    expect(slides).toHaveBeenCalledTimes(3);
  });

  it('jumps instead for someone who asked for less motion', () => {
    stubMatchMedia((q) => q === '(prefers-reduced-motion: reduce)');
    open(['Witch', 'Cellar', 'Village']);
    pick('Sort', 'Most bonuses');
    expect(hand()).toEqual(['Village', 'Witch', 'Cellar']);
    expect(slides).not.toHaveBeenCalled();
  });

  it.each([
    { phone: true, at: 'translate(calc(44 * min(1px, 0.276243cqw)), 1.06548px) rotate(5deg)' },
    { phone: false, at: 'translate(calc(62 * min(1px, 0.108932cqw)), 1.30522px) rotate(5deg)' },
  ])('is as wide as its screen: phone $phone', ({ phone, at }) => {
    stubMatchMedia(phone);
    open(['Smithy', 'Village', 'Market']);
    expect(heldCard('Village').frame.style.transform).toBe(at);
  });

  it('keeps still under a resting mouse while the keyboard is in it', () => {
    open(['Smithy', 'Village', 'Market']);
    const group = kingdomGroup('Your Kingdom');
    const inIt = vi.spyOn(group, 'querySelector').mockReturnValue(heldCard('Smithy').button);
    point('Market', 'mouse');
    expect(inIt).toHaveBeenCalledWith(':focus-visible');
    inIt.mockRestore();
    expect(minus()).toEqual([]);
    point('Market', 'mouse');
    vi.spyOn(group, 'querySelector').mockReturnValue(heldCard('Smithy').button);
    fireEvent.pointerLeave(group);
    vi.restoreAllMocks();
    expect(minus()).toEqual(['Remove Market']);
    // Pressing the minus leaves the focus where it is.
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Remove Market' }))).toBe(false);
  });

  it('stays still under a finger, which brings the card up instead', () => {
    open(['Smithy', 'Village']);
    point('Smithy', 'touch');
    expect(minus()).toEqual([]);
    expect(screen.queryByRole('dialog', { name: /^Smithy/ })).toBeNull();
    click(heldCard('Smithy').button);
    expect(screen.getByRole('dialog', { name: 'Smithy, costs 4' })).toHaveTextContent('+3 cards');
  });

  it('shows the card the keyboard reaches, and lets it go on the way out', () => {
    open(['Smithy', 'Village']);
    const { button } = heldCard('Smithy');
    vi.spyOn(button, 'matches').mockReturnValue(true);
    fireEvent.focus(button);
    expect(minus()).toEqual(['Remove Smithy']);
    // On to its own minus: still open.
    fireEvent.blur(button, { relatedTarget: screen.getByRole('button', { name: 'Remove Smithy' }) });
    expect(minus()).toEqual(['Remove Smithy']);
    fireEvent.blur(button, { relatedTarget: null });
    expect(minus()).toEqual([]);
  });

  it('does not open a card that takes the focus from a press', () => {
    open(['Smithy']);
    const { button } = heldCard('Smithy');
    vi.spyOn(button, 'matches').mockReturnValue(false);
    fireEvent.focus(button);
    expect(minus()).toEqual([]);
  });
});

describe('a card up close', () => {
  const up = () => screen.queryByRole('dialog', { name: 'Smithy, costs 4' });

  it('goes back in the hand on Keep, Escape or a press beside it', () => {
    const { onClose, saved } = open(['Smithy', 'Village']);
    click(heldCard('Smithy').button);
    click(screen.getByRole('button', { name: 'Keep' }));
    expect(up()).toBeNull();
    click(heldCard('Smithy').button);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(up()).toBeNull();
    click(heldCard('Smithy').button);
    click(up()!.parentElement!.querySelector<HTMLElement>('.pick-backdrop')!);
    expect(up()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
  });

  it('leaves the hand on Remove, and doesn’t come up by itself when picked again', () => {
    open(['Smithy', 'Village']);
    heldCard('Smithy').button.focus();
    click(heldCard('Smithy').button);
    expect(up()).toHaveAttribute('tabindex', '-1');
    // Its words, once: nothing is drawn over them.
    expect(up()!.querySelector('.sr-only')).toBeNull();
    const focus = vi.spyOn(screen.getByRole('button', { name: 'Done' }), 'focus');
    click(screen.getByRole('button', { name: 'Remove' }));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(up()).toBeNull();
    expect(hand()).toEqual(['Village']);
    // The focus was on the card that went.
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
    click(kingdomCard('Smithy'));
    expect(up()).toBeNull();
  });
});

describe('Done and the pictures', () => {
  it('closes on Done', () => {
    const { onClose } = open();
    expect(screen.getByRole('button', { name: 'Done' })).not.toHaveFocus();
    click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('draws each card as its name and cost until its picture is in', async () => {
    const ART = 'data:image/webp;base64,UklGRAAAAABXRUJQ';
    const asked = vi.fn<(variables: Record<string, unknown>) => object>(() => ({
      kingdomPictures: [{ name: 'Smithy', image: ART }],
    }));
    vi.resetModules();
    stubGraphql({ KingdomPictures: asked });
    const { default: Fresh } = await import('../components/KingdomSheet');
    render(
      <Fresh title="Kingdom cards" picked={['Smithy']} expansion={false} onChange={() => {}} onClose={() => {}} />,
    );
    expect(kingdomCard('Smithy')).toHaveTextContent('SmithyCosts 4');
    await waitFor(() => expect(kingdomCard('Smithy').querySelector('img')).toHaveAttribute('src', ART));
    expect(kingdomCard('Smithy')).not.toHaveTextContent('Costs 4');
    // Its button says what it does, so the card itself is silent.
    expect(kingdomCard('Smithy').querySelector('.sr-only')).toBeNull();
    expect(kingdomCard('Smithy').firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(kingdomCard('Smithy').querySelector('img')).toHaveAttribute('draggable', 'false');
    expect(kingdomCard('Village')).toHaveTextContent('VillageCosts 3');
    expect(asked.mock.calls[0][0]).toEqual({ whole: true });
    expect(screen.getByText(/^Unofficial fan site/)).toBeInTheDocument();
    click(heldCard('Smithy').button);
    const dialog = screen.getByRole('dialog', { name: 'Smithy, costs 4' });
    expect(dialog.querySelector('img')).toHaveAttribute('src', ART);
    expect(dialog.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(within(dialog).getByText('+3 cards')).toHaveClass('sr-only');
  });
});
