import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { NumberPad } from '../components/FilterBar/NumberPad';
import { FilterProvider } from '../context/FilterContext';

const pad = (url = '/') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <NumberPad />
      </FilterProvider>
    </MemoryRouter>,
  );
const key = (name: string) => screen.getByRole('button', { name });

describe('NumberPad', () => {
  it('keeps its keys out of the tab order', () => {
    pad();
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAttribute('tabindex', '-1');
  });

  it('keeps the field focused by refusing a mouse press anywhere in it, until it is gone', () => {
    const { unmount } = pad();
    const group = screen.getByRole('group', { name: 'Number of players pad' });
    expect(fireEvent.mouseDown(group)).toBe(false);
    expect(fireEvent.mouseDown(key('Any'))).toBe(false);
    unmount();
    expect(fireEvent.mouseDown(group)).toBe(true);
  });

  it('marks the digit that is the count, and Any when there is none', () => {
    pad();
    expect(key('Any')).toHaveAttribute('aria-pressed', 'true');
    for (const d of '123456789') expect(key(d)).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(key('4'));
    expect(key('Any')).toHaveAttribute('aria-pressed', 'false');
    expect(key('4')).toHaveAttribute('aria-pressed', 'true');
    expect(key('5')).toHaveAttribute('aria-pressed', 'false');
  });

  it('makes 10 from a 1 then a 0, deletes a digit, and clears with Any', () => {
    pad();
    fireEvent.click(key('1'));
    fireEvent.click(key('0'));
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
    fireEvent.click(key('Delete'));
    expect(key('1')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(key('Any'));
    expect(key('Any')).toHaveAttribute('aria-pressed', 'true');
  });
});
