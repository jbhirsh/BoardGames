import { fireEvent, screen, within } from '@testing-library/react';

// Reading and filling in the score sheet (ScoreTable) as a table does.

export const sheet = () => screen.getByRole('table', { name: 'Scores by category' });

/** A player's square, by its row's full name. */
export const square = (row: string, player = 'Player 1') =>
  within(sheet()).getByRole('button', { name: (name) => name.endsWith(`, ${row}, ${player}`) });

/** The open square's keys. */
export const keys = () => screen.queryByTestId('score-keys')!;
export const key = (name: string) => within(keys()).getByRole('button', { name });
export const press = (...names: string[]) => names.forEach((name) => fireEvent.click(key(name)));

const NAMED: Readonly<Record<string, string>> = { '+': 'Ticket made' };

/** Opens a player's square and presses its keys: "42", "21+8-9", or a few-numbers row's one key. */
export function fill(row: string, text: string, player = 'Player 1') {
  const cell = square(row, player);
  if (cell.getAttribute('aria-pressed') !== 'true') fireEvent.click(cell);
  const minus = within(keys()).queryByRole('button', { name: 'Ticket missed' }) ? 'Ticket missed' : 'Below zero';
  if (within(keys()).queryByRole('button', { name: text })) press(text);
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
  const open = within(sheet())
    .getAllByRole('button')
    .find((b) => b.getAttribute('aria-pressed') === 'true');
  if (open) fireEvent.click(open);
  fireEvent.click(screen.getByRole('button', { name: 'See results' }));
}

/** The headings the Scoring Rules card has its rules under. */
export const ruleHeadings = () =>
  within(screen.getByRole('region', { name: 'Scoring rules' }))
    .getAllByRole('heading', { hidden: true })
    .map((h) => h.textContent.trim());
