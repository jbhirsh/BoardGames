import { within } from '@testing-library/react';

/**
 * The Kingdom picker's parts, found without a role query over the whole picker. One by name works
 * out the name of every card, which took most of a test.
 */

type Group = 'Sets' | 'Choices' | 'Cards';
export const kingdomGroup = (label: Group) =>
  document.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`)!;

/** The cards listed, in order. */
export const kingdomCards = () => [...kingdomGroup('Cards').querySelectorAll('button')];
export const cardName = (b: HTMLElement) => b.querySelector('span')!.firstChild!.textContent;
export const kingdomCard = (name: string) => kingdomCards().find((b) => cardName(b) === name)!;

/** The row of Sort, View, Deal 10 and Clear choices, with whichever menu is open. */
export const choices = () => within(kingdomGroup('Choices'));
/** One of its buttons. */
export const choice = (name: string) => choices().getByRole('button', { name });

/** The pop-up's count, which shows the chosen cards alone. */
export const onlyChosen = (sheet: HTMLElement) =>
  within(within(sheet).getByRole('status').parentElement!).getByRole('button', { name: /Show only chosen cards/ });
