import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ComponentProps } from 'react';
import TableRowCells from '../components/TableRowCells';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';

type Props = ComponentProps<typeof TableRowCells>;

const base: Props = {
  name: 'Cell Game',
  players: '2–5',
  dur: '90 min',
  mins: 90,
  short: 'A game of cells.',
  kw: ['strategy', 'abstract'],
  awards: [],
  isOpen: false,
  onToggle: () => {},
};

function FilterProbe() {
  const { state } = useFilter();
  return <output>{`${state.duration}|${[...state.keywords].join(',')}`}</output>;
}

function renderCells(overrides: Partial<Props> = {}, onRowClick = vi.fn()) {
  const utils = render(
    <MemoryRouter>
      <FilterProvider>
        <table>
          <tbody>
            <tr onClick={onRowClick}>
              <TableRowCells {...base} {...overrides} />
            </tr>
          </tbody>
        </table>
        <FilterProbe />
      </FilterProvider>
    </MemoryRouter>,
  );
  return { ...utils, row: utils.container.querySelector('tr')!, onRowClick };
}

describe('TableRowCells', () => {
  it('shows its keywords as tiny pills in two columns, shortest first, each a button that filters', () => {
    const { row } = renderCells({ kw: ['strategy', 'abstract', 'family'] });
    const tags = row.querySelector('.col-kw > div > div')!;
    expect(tags).toHaveClass('grid', 'grid-cols-2');
    expect(tags.querySelectorAll('.kw-pill')).toHaveLength(3);
    expect(row.querySelectorAll('.col-kw [role=button]')).toHaveLength(3);
  });

  it('keeps a tap on a keyword from opening the row', () => {
    const { row, onRowClick } = renderCells();
    fireEvent.click(within(row).getByText('Strategy'));
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("shows the game's own time on the duration pill and names the budget it filters to", () => {
    renderCells({ dur: '20 min', mins: 20 });
    const pill = screen.getByRole('button', { name: '20 min: show games up to 30 min' });
    expect(pill).toHaveTextContent('20 min');
    expect(pill).toHaveClass('dur-medium');
  });

  it('leaves the pill as plain text for a game longer than every budget', () => {
    renderCells();
    expect(screen.getByText('90 min')).not.toHaveAttribute('role');
    expect(screen.queryByRole('button', { name: /90 min/ })).not.toBeInTheDocument();
  });

  it('renders the shared cells in header order with the table classes', () => {
    const { row } = renderCells({ awards: [{ name: 'Spiel des Jahres', year: 2020, result: 'Winner' }] });
    // The column hooks; the rest of each class list is its utilities.
    const hooks = (td: Element) => [...td.classList].filter((c) => c.startsWith('col-')).join(' ');
    const cells = Array.from(row.children).map(hooks);
    expect(cells).toEqual([
      'col-name',
      'col-hide col-players-h col-players',
      '',
      'col-hide col-short',
      'col-hide col-tags col-kw',
      'col-actions',
    ]);
    expect(row.querySelector('td.col-name .col-name-wrap .col-name')).toHaveTextContent('Cell Game');
    expect(row.querySelector('.col-name-wrap .mobile-short')).toHaveTextContent('A game of cells.');
    // The award count sits on the name's line and opens the list of wins.
    // The award count closes the description, in its column and in the copy
    // folded under the name for narrow widths.
    expect(row.querySelector('td.col-short .row-badges .awards')).toContainElement(
      screen.getAllByRole('button', { name: 'Cell Game: 1 award, show which' })[1],
    );
    expect(row.querySelector('.col-name-wrap .mobile-short .row-badges .awards')).toBeInTheDocument();
    expect(row.querySelector('td.col-players')).toHaveTextContent('2–5');
    expect(row.querySelector('.row-dur')).toHaveClass('dur-long');
    expect(row.querySelector('.row-dur')).toHaveTextContent('90 min');
    expect(row.querySelector('td.col-short')).toHaveTextContent('A game of cells.');
    expect(Array.from(row.querySelectorAll('.col-kw .kw-pill')).map((p) => p.textContent)).toEqual([
      'Strategy',
      'Abstract',
    ]);
    expect(row.querySelector('.col-actions')).toBeEmptyDOMElement();
  });

  it('leaves the duration cell empty when the play time is unknown', () => {
    const { row } = renderCells({ dur: '' });
    const durCell = row.children[2];
    expect(durCell).toBeEmptyDOMElement();
    expect(row.querySelector('.row-dur')).toBeNull();
  });

  it('slots the extra cell in just before the actions cell', () => {
    const { row } = renderCells({ extra: <td className="col-vote">7</td> });
    const classes = Array.from(row.children).map((td) =>
      [...td.classList].filter((c) => c.startsWith('col-')).join(' '),
    );
    expect(classes.slice(-2)).toEqual(['col-vote', 'col-actions']);
    expect(row.children).toHaveLength(7);
    expect(row.querySelector('.col-vote')).toHaveTextContent('7');
  });

  it('holds the given Play, and nothing else, in the actions cell', () => {
    const { row } = renderCells({ play: <a href="/rules/x">Play</a> });
    const cell = row.querySelector('td.col-actions')!;
    expect(Array.from(cell.children).map((el) => el.tagName)).toEqual(['A']);
  });

  it('keeps an empty difficulty cell for a version shown in the row, so later columns stay put', () => {
    const { row } = renderCells({ difficulty: null });
    const cell = row.querySelector('td.col-diff')!;
    expect(cell).toBeEmptyDOMElement();
    expect(row.querySelectorAll('td')).toHaveLength(renderCells({ difficulty: {} }).row.querySelectorAll('td').length);
  });

  it('reads out a rated difficulty and shows no dash', () => {
    const { row } = renderCells({ difficulty: { weight: 2.3 } });
    const cell = row.querySelector('td.col-diff')!;
    expect(cell).toHaveTextContent('Difficulty: Medium');
    expect(cell.querySelectorAll('svg rect')).toHaveLength(3);
    expect(cell.querySelector('.diff-none')).toBeNull();
    expect(screen.queryByText('Not rated on BoardGameGeek')).not.toBeInTheDocument();
  });

  it('shows a dash for a game BoardGameGeek has not rated, and says so to a screen reader', () => {
    const { row } = renderCells({ difficulty: {} });
    const cell = row.querySelector<HTMLElement>('td.col-diff')!;
    const dash = cell.querySelector('.diff-none')!;
    expect(dash).toHaveTextContent(/^–$/);
    expect(dash).toHaveAttribute('aria-hidden', 'true');
    expect(within(cell).getByText('Not rated on BoardGameGeek')).toHaveClass('sr-only');
    expect(cell).toHaveTextContent(/^–Not rated on BoardGameGeek$/);
  });

  it('opens with the name button once, without bubbling to the row, and says when it is open', () => {
    const onToggle = vi.fn();
    const { row, onRowClick, unmount } = renderCells({ onToggle });
    const chevron = screen.getByRole('button', { name: 'More about Cell Game' });
    expect(chevron).toHaveAttribute('type', 'button');
    expect(chevron).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(chevron);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.click(row);
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
    unmount();

    renderCells({ isOpen: true });
    expect(screen.getByRole('button', { name: 'More about Cell Game' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('filters by duration from the pill without toggling the row', () => {
    const { onRowClick } = renderCells({ dur: '45 min', mins: 45 });
    expect(screen.getByRole('status')).toHaveTextContent('all|');
    fireEvent.click(screen.getByText('45 min'));
    expect(screen.getByRole('status')).toHaveTextContent('60|');
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
