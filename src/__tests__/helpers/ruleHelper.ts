import { fireEvent, screen, within } from '@testing-library/react';

/** Opens the Rule Helper if closed, then Setup: the way to a setup card (#624). */
export function openSetup() {
  const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
  if (toggle) fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Setup' }));
}

/** Opens the Rule Helper if closed, then Game end (Score and Scoring Rules). */
export function openGameEnd() {
  const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
  if (toggle) fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Game end' }));
}
