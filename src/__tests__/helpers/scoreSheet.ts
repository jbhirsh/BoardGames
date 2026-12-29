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

/** What a row's squares show, a player each; "" for an empty one. */
export const cells = (row: string) =>
  within(within(sheet()).getByRole('rowheader', { name: row }).closest('tr')!)
    .getAllByRole('cell')
    .map((c) => c.textContent);

/** The rows' full names, down the sheet. */
export const rowNames = () =>
  within(sheet())
    .getAllByRole('rowheader')
    .map((h) => h.getAttribute('aria-label') ?? h.textContent);

/** Each player's column heading: name, then total. */
export const heads = () =>
  within(sheet())
    .getAllByRole('columnheader')
    .map((h) =>
      [...h.querySelectorAll('[data-lint-input], [data-testid=player-total]')].map((s) => s.textContent).join(' '),
    );

/** The totals alone. */
export const totals = () => heads().map((h) => h.split(' ').at(-1));

/** Whose columns carry the winner's crown. */
export const winners = () =>
  within(sheet())
    .getAllByRole('columnheader')
    .flatMap((h) => (h.querySelector('.text-crown') ? [h.querySelector('[data-lint-input]')!.textContent] : []));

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
