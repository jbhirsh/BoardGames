import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Segmented from '../components/Segmented';

afterEach(cleanup);
const items = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
];

describe('Segmented', () => {
  it('shares the track out evenly only when asked to fill', () => {
    const { rerender } = render(<Segmented items={items} value="a" onChange={vi.fn()} label="L" />);
    const group = screen.getByRole('group', { name: 'L' });
    expect(group.style.gridTemplateColumns).toBe('');
    expect(group.className).toContain('flex');
    rerender(<Segmented items={items} value="a" onChange={vi.fn()} label="L" fill />);
    expect(group.style.gridTemplateColumns).toBe('repeat(3, minmax(0px, 1fr))');
    expect(group.className).toContain('grid');
    expect(group.className).not.toContain('w-max');
  });
});
