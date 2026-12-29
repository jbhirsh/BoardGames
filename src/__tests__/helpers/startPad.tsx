import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

/** Presses Start when the pad is asking for names first; a game already in play has none to press. */
export function startPad() {
  const button = screen.queryByText('Start', { selector: 'button' });
  if (button) fireEvent.click(button);
}

/** Renders a pad and starts it, unless the test is about the setup (`start: false`). */
export function mountPad(ui: ReactElement, { start = true }: { start?: boolean } = {}) {
  const result = render(ui);
  if (start) startPad();
  return result;
}
