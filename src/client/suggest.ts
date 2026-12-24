import { focusTarget } from './focus';

/**
 * Takes the reader to the wishlist's suggestion form (header button, or
 * PhoneNav on phones). It mounts with the entries, so callers wait for
 * them.
 */
export function goToSuggest(): void {
  const form = document.getElementById('suggest')!;
  form.scrollIntoView({ block: 'start' });
  focusTarget(form, 'field', { preventScroll: true });
}
