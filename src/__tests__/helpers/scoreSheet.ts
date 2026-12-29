import { fireEvent, screen, within } from '@testing-library/react';
import { buttonIn, buttonsIn } from './buttons';

// Reading and filling in the score sheet (ScoreTable) as a table does.

export const sheet = () => screen.getByText('Scores by category', { selector: 'caption' }).closest('table')!;

/** A player's square, by its row's full name. */
export const square = (row: string, player = 'Player 1') =>
  buttonIn(sheet(), (label) => label.endsWith(`, ${row}, ${player}`));

/** The open square's keys. */
export const keys = () => screen.queryByTestId('score-keys')!;
export const key = (name: string) => buttonIn(keys(), name);
export const press = (...names: string[]) => names.forEach((name) => fireEvent.click(key(name)));

const NAMED: Readonly<Record<string, string>> = { '+': 'Ticket made' };

/** Opens a player's square and presses its keys: "42", "21+8-9", or a few-numbers row's one key. */
export function fill(row: string, text: string, player = 'Player 1') {
  const cell = square(row, player);
  if (cell.getAttribute('aria-pressed') !== 'true') fireEvent.click(cell);
  const has = (name: string) => buttonsIn(keys(), name).length > 0;
  const minus = has('Ticket missed') ? 'Ticket missed' : 'Below zero';
  if (has(text)) press(text);
  else press(...[...text].map((c) => (c === '-' ? minus : (NAMED[c] ?? c))));
}

// The sheet's headings by their markup: a role query over the whole table is slow.
const headings = (scope: 'row' | 'col') => [...sheet().querySelectorAll<HTMLElement>(`th[scope="${scope}"]`)];
const labelOf = (h: HTMLElement) => h.getAttribute('aria-label') ?? h.textContent;

/** What a row's squares show, a player each; "" for an empty one. Fails unless one row has that name. */
export function cells(row: string) {
  const [found, ...more] = headings('row').filter((h) => labelOf(h) === row);
  if (!found || more.length) throw new Error(`Not one row "${row}", among: ${rowNames().join(' | ')}`);
  return [...found.closest('tr')!.cells].slice(1).map((c) => c.textContent);
}

/** The rows' full names, down the sheet. */
export const rowNames = () => headings('row').map(labelOf);

/** Each player's column heading: name, then total. */
export const heads = () =>
  headings('col').map((h) =>
    [...h.querySelectorAll('[data-lint-input], [data-testid=player-total]')].map((s) => s.textContent).join(' '),
  );

/** The totals alone. */
export const totals = () => heads().map((h) => h.split(' ').at(-1));

/** Whose columns carry the winner's crown. */
export const winners = () =>
  headings('col').flatMap((h) =>
    h.querySelector('.text-crown') ? [h.querySelector('[data-lint-input]')!.textContent] : [],
  );

/** Closes the keys and asks for the result. */
export function showResults() {
  const open = sheet().querySelector('button[aria-pressed="true"]');
  if (open) fireEvent.click(open);
  fireEvent.click(screen.getByText('See results', { selector: 'button' }));
}

/** The headings the Scoring Rules card has its rules under. */
export const ruleHeadings = () =>
  within(screen.getByRole('region', { name: 'Scoring rules' }))
    .getAllByRole('heading', { hidden: true })
    .map((h) => h.textContent.trim());
