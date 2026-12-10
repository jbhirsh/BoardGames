import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';

/** Presses Start when the pad is asking for names first; a game already in play has none to press. */
export function startPad() {
  const button = screen.queryByRole('button', { name: 'Start' });
  if (button) fireEvent.click(button);
}

/** Renders a pad and starts it, unless the test is about the setup (`start: false`). */
export function mountPad(ui: ReactElement, { start = true }: { start?: boolean } = {}) {
  const result = render(ui);
  if (start) startPad();
  return result;
}

/** Gets to the results the way a table does: on to the last player, then their See results button. */
export function showResults() {
  const cards = within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button');
  fireEvent.click(cards[cards.length - 1]);
  fireEvent.click(screen.getByRole('button', { name: 'See results' }));
}
