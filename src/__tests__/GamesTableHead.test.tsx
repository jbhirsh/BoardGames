import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GamesTableHead, { COLLECTION_COLUMNS, TABLE_COLUMNS } from '../components/GamesTableHead';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { CollectionFixture } from './helpers/GamesFixture';

function Probe() {
  const { state } = useFilter();
  return <output>{state.sort}</output>;
}

function renderHead(props: { difficulty?: boolean; extra?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <CollectionFixture>
        <FilterProvider>
          <table>
            <GamesTableHead
              difficulty={props.difficulty}
              extra={props.extra ? <th data-testid="extra">Votes</th> : undefined}
            />
          </table>
          <Probe />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

const headers = () => screen.getAllByRole('columnheader', { hidden: true });
const header = (name: RegExp) => screen.getByRole('columnheader', { name, hidden: true });
const arrow = (th: HTMLElement) => th.querySelector('span') as HTMLElement;

describe('GamesTableHead', () => {
  it('counts its columns', () => {
    expect(TABLE_COLUMNS).toBe(6);
    expect(COLLECTION_COLUMNS).toBe(7);
  });

  it('renders the shared columns in order, with the actions last', () => {
    renderHead();
    expect(headers().map((th) => th.textContent?.trim())).toEqual([
      'Name',
      'Players',
      'Duration',
      'Description',
      'Keywords',
      'Actions',
    ]);
    expect(headers()).toHaveLength(TABLE_COLUMNS);
  });

  it('adds the level (difficulty) column after duration, and the extra one before the actions', () => {
    renderHead({ difficulty: true, extra: true });
    expect(headers().map((th) => th.textContent?.trim())).toEqual([
      'Name',
      'Players',
      'Duration',
      'Level',
      'Description',
      'Keywords',
      'Votes',
      'Actions',
    ]);
    expect(headers()).toHaveLength(COLLECTION_COLUMNS + 1);
  });

  it('marks the sortable headers as clickable and the plain ones not', () => {
    renderHead({ difficulty: true });
    for (const name of [/^Name/, /^Players/, /^Duration/, /^Level/]) {
      expect(header(name)).toHaveClass('sortable', 'cursor-pointer', 'select-none');
    }
    for (const name of [/^Description/, /^Keywords/, /^Actions/]) {
      expect(header(name)).not.toHaveClass('sortable');
      expect(header(name)).not.toHaveClass('cursor-pointer');
    }
  });

  it('lays each column out by width and breakpoint', () => {
    renderHead({ difficulty: true });
    expect(header(/^Name/)).toHaveClass('xl:w-64', 'min-[1250px]:w-72');
    expect(header(/^Players/)).toHaveClass('hidden', 'lg:table-cell', 'lg:max-xl:w-18');
    expect(header(/^Duration/)).toHaveClass('w-[1%]', 'sm:w-26', 'xl:w-auto');
    expect(header(/^Level/)).toHaveClass('hidden', '2xl:table-cell');
    expect(header(/^Description/)).toHaveClass('hidden', 'xl:table-cell');
    expect(header(/^Keywords/)).toHaveClass('hidden', 'sm:table-cell', 'sm:min-w-40', 'xl:min-w-44', '2xl:min-w-65');
    expect(header(/^Actions/)).toHaveClass('w-[1%]', 'sm:w-13', 'xl:w-[1%]');
    expect(header(/^Actions/)).not.toHaveClass('hidden');
    expect(screen.getByText('Actions')).toHaveClass('sr-only');
  });

  it('sorts ascending on the first click and descending on the second, per column', () => {
    renderHead({ difficulty: true });
    for (const [name, col] of [
      [/^Name/, 'name'],
      [/^Players/, 'players'],
      [/^Duration/, 'dur'],
      [/^Level/, 'weight'],
    ] as const) {
      fireEvent.click(header(name));
      expect(screen.getByRole('status')).toHaveTextContent(`${col}-asc`);
      fireEvent.click(header(name));
      expect(screen.getByRole('status')).toHaveTextContent(`${col}-desc`);
    }
  });

  it('shows the sorted column ascending: its class and a blue up arrow, and no arrow on the others', () => {
    renderHead();
    fireEvent.click(header(/^Players/));
    const players = header(/^Players/);
    expect(players).toHaveClass('sort-asc');
    expect(players).not.toHaveClass('sort-desc');
    expect(arrow(players)).toHaveTextContent('▲');
    expect(arrow(players)).toHaveClass('text-blue', 'opacity-100');
    expect(arrow(players)).not.toHaveClass('text-text3');
    const name = header(/^Name/);
    expect(name).not.toHaveClass('sort-asc');
    expect(name).not.toHaveClass('sort-desc');
    expect(name.querySelector('span')).toBeNull();
  });

  it('shows the sorted column descending: its class and a blue down arrow', () => {
    renderHead();
    fireEvent.click(header(/^Duration/));
    fireEvent.click(header(/^Duration/));
    const dur = header(/^Duration/);
    expect(dur).toHaveClass('sort-desc');
    expect(dur).not.toHaveClass('sort-asc');
    expect(arrow(dur)).toHaveTextContent('▼');
    expect(arrow(dur)).toHaveClass('text-blue', 'opacity-100');
    expect(header(/^Name/).querySelector('span')).toBeNull();
  });

  it('shows no arrow until a column is sorted, and keeps its geometry when one is', () => {
    renderHead();
    for (const th of headers()) expect(th.textContent).not.toMatch(/[▲▼]/);
    fireEvent.click(header(/^Name/));
    expect(arrow(header(/^Name/))).toHaveClass('ml-0.75', 'inline-block', 'text-[12px]');
  });
});
