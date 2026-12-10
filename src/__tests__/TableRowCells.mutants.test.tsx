import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ComponentProps } from 'react';
import TableRowCells from '../components/TableRowCells';
import { FilterProvider } from '../context/FilterContext';

afterEach(cleanup);

type Props = ComponentProps<typeof TableRowCells>;
const base: Props = {
  name: 'Cell Game',
  players: '2–5',
  dur: '90 min',
  mins: 90,
  short: 'A game of cells.',
  kw: ['strategy'],
  awards: [],
  isOpen: false,
  onToggle: () => {},
};

function cells(over: Partial<Props> = {}) {
  const { container } = render(
    <MemoryRouter>
      <FilterProvider>
        <table>
          <tbody>
            <tr>
              <TableRowCells {...base} {...over} />
            </tr>
          </tbody>
        </table>
      </FilterProvider>
    </MemoryRouter>,
  );
  return container;
}

describe('TableRowCells pencil', () => {
  const pencil = <button type="button">Edit</button>;

  it('sits on the art’s corner when there is art, and on a zero-size anchor when there is none', () => {
    let c = cells({ img: '/a.png', edit: pencil });
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
    expect(c.querySelector('.size-0')).toBeNull();
    cleanup();
    c = cells({ edit: pencil });
    expect(c.querySelector('.size-0 button')).not.toBeNull();
  });

  it('makes no anchor for a pencil nobody gets', () => {
    expect(cells({}).querySelector('.size-0')).toBeNull();
    cleanup();
    expect(cells({ img: '/a.png' }).querySelector('.size-0')).toBeNull();
  });
});

describe('TableRowCells players', () => {
  it('shows the count with its icon, and nothing for an unknown one', () => {
    const c = cells();
    const cell = c.querySelector('.col-players') as HTMLElement;
    expect(cell).toHaveTextContent('2–5');
    expect(cell.querySelector('span svg')).not.toBeNull();
    cleanup();
    const empty = cells({ players: '' }).querySelector('.col-players') as HTMLElement;
    expect(empty.querySelector('span')).toBeNull();
    expect(empty.textContent).toBe('');
  });
});

describe('TableRowCells arriving', () => {
  it('is a small badge on the corner of Play when there is a Play, a calendar alone when not', () => {
    cells({ arriving: '2027-01-01', play: <button type="button">Play</button> });
    expect(screen.getByRole('button', { name: /arriving/ }).className).toContain('rounded-full');
    cleanup();
    cells({ arriving: '2027-01-01' });
    const alone = screen.getByRole('button', { name: /arriving/ });
    expect(alone.className).not.toContain('rounded-full');
    expect(alone.className).toContain('inline-flex');
  });
});
