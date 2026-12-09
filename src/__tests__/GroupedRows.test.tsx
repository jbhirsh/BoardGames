import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import GroupedRows from '../components/GroupedRows';

afterEach(() => vi.restoreAllMocks());

const labels = { a: 'Group A', b: 'Group B' };
const row = (n: string) => (
  <tr>
    <td>{n}</td>
  </tr>
);

const keyedRow = (n: string) => (
  <tr key={n}>
    <td>{n}</td>
  </tr>
);

describe('GroupedRows', () => {
  it('keys each group by its own name, so React tells them apart', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = (keys: ('a' | 'b')[]) => (
      <table>
        <tbody>
          <GroupedRows groups={keys.map((key) => ({ key, items: [key] }))} labels={labels} columns={2} row={keyedRow} />
        </tbody>
      </table>
    );
    const { rerender } = render(view(['a', 'b']));
    const b = screen.getByText('Group B');
    rerender(view(['b']));
    expect(screen.getByText('Group B')).toBe(b);
    expect(error.mock.calls).toEqual([]);
  });

  it('puts each group under a heading row across the table', () => {
    render(
      <table>
        <tbody>
          <GroupedRows
            groups={[
              { key: 'a', items: ['1', '2'] },
              { key: 'b', items: ['3'] },
            ]}
            labels={labels}
            columns={5}
            row={row}
          />
        </tbody>
      </table>,
    );
    const heading = screen.getByText('Group A');
    expect(heading).toHaveAttribute('colspan', '5');
    expect(heading.closest('tr')).toHaveClass('list-group-row');
    expect([...document.querySelectorAll('tr')].map((tr) => tr.textContent)).toEqual([
      'Group A',
      '1',
      '2',
      'Group B',
      '3',
    ]);
  });

  it('shows a flat list with no heading, keyed so React has nothing to warn of', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <table>
        <tbody>
          <GroupedRows groups={[{ key: null, items: ['1', '2'] }]} labels={labels} columns={5} row={row} />
        </tbody>
      </table>,
    );
    expect(document.querySelector('.list-group-row')).toBeNull();
    expect([...document.querySelectorAll('tr')].map((tr) => tr.textContent)).toEqual(['1', '2']);
    expect(error.mock.calls).toEqual([]);
  });
});
