import { fireEvent, screen } from '@testing-library/react';
import { buttonsIn, press } from './buttons';

function open(tab: string) {
  const [toggle] = buttonsIn(document, 'Rule Helper');
  if (toggle?.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
  press(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), tab);
}

/** Opens the Rule Helper if closed, then Setup: the way to a setup card (#624). */
export function openSetup() {
  open('Setup');
}

/** Opens the Rule Helper if closed, then Game end (Score and Scoring Rules). */
export function openGameEnd() {
  open('Game end');
}

/** Opens the Rule Helper if closed, then How to play. */
export function openHowToPlay() {
  open('How to play');
}
