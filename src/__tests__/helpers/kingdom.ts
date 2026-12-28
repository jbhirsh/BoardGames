import { within } from '@testing-library/react';
import { KINGDOM_LIST } from '../../utils/kingdomCards';

/**
 * The Kingdom pop-up's parts, found without a role query over the whole list. One by name works
 * out the name of every card, which took most of a test.
 */

type Group = 'Sets' | 'Choices' | 'Cards' | 'Your Kingdom';
export const kingdomGroup = (label: Group) =>
  document.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`)!;

/** The cards listed, in order. */
export const kingdomCards = () => [...kingdomGroup('Cards').querySelectorAll('button')];
/** The name printed on a listed card. */
export const cardName = (b: HTMLElement) => b.getAttribute('aria-label')!.split(', costs ')[0]!;
export const kingdomCard = (name: string) => kingdomCards().find((b) => cardName(b) === name)!;

/** The row of Sort, Size, Deal 10 and Clear choices, with whichever menu is open. */
export const choices = () => within(kingdomGroup('Choices'));
/** One of its buttons. */
export const choice = (name: string) => choices().getByRole('button', { name });

/** A card in the hand, its button to look at it, and the frame that places it. */
export const heldCard = (name: string) => {
  const button = kingdomGroup('Your Kingdom').querySelector<HTMLElement>(`button[aria-label="Look at ${name}"]`)!;
  return { button, frame: button.parentElement! };
};

/** The hand's cards from left to right, by where each is drawn. Empty with no hand. */
export const hand = () => {
  const x = (el: HTMLElement) => Number(/translate\(calc\((-?[\d.]+) \*/.exec(el.style.transform)![1]);
  return KINGDOM_LIST.map((c) => c.title)
    .filter((name) => kingdomGroup('Your Kingdom')?.querySelector(`button[aria-label="Look at ${name}"]`))
    .sort((a, b) => x(heldCard(a).frame) - x(heldCard(b).frame));
};

/** The pop-up's count, which shows the chosen cards alone. */
export const onlyChosen = (sheet: HTMLElement) =>
  within(within(sheet).getByRole('status').parentElement!).getByRole('button', { name: /Show only chosen cards/ });
