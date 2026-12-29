import { fireEvent } from '@testing-library/react';

// Buttons found by their label or their text. A role query works out every button's name each time,
// which is slow in a test that taps a lot. As one does, these skip a hidden button, or one with
// another role.

type Name = string | RegExp | ((label: string) => boolean);
const labelOf = (button: Element) => (button.getAttribute('aria-label') ?? button.textContent).trim();
const fits = (label: string, name: Name) =>
  typeof name === 'string' ? label === name : typeof name === 'function' ? name(label) : name.test(label);

/** The buttons in `box` by that name. */
export const buttonsIn = (box: ParentNode, name: Name) =>
  [...box.querySelectorAll<HTMLElement>('button:not([role]), [role="button"]')].filter(
    (button) => fits(labelOf(button), name) && !button.closest('[hidden], [aria-hidden="true"]'),
  );

/** The one button in `box` by that name. Fails, saying what is there, on none or several. */
export function buttonIn(box: ParentNode, name: Name): HTMLElement {
  const found = buttonsIn(box, name);
  if (found.length !== 1) {
    const all = buttonsIn(box, () => true).map(labelOf);
    throw new Error(`${found.length} buttons are "${String(name)}", among: ${all.join(' | ')}`);
  }
  return found[0]!;
}

/** Presses the one button in `box` by that name. */
export const press = (box: ParentNode, name: Name) => fireEvent.click(buttonIn(box, name));
