import { fireEvent, screen, within } from '@testing-library/react';

/** Opens the Rule Helper card if it is closed, then its Setup tab: the way to a game's setup card (#624). */
export function openSetup() {
  const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
  if (toggle) fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Setup' }));
}

/** Opens the Rule Helper card if it is closed, then its Game end tab: where the Score button and Scoring Rules are. */
export function openGameEnd() {
  const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
  if (toggle) fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Game end' }));
}
