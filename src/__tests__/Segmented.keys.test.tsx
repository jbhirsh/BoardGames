import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Segmented from '../components/Segmented';

const items = [
  { key: 'a', label: 'A', disabled: true },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
] as const;

function Harness() {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('b');
  return <Segmented radio label="Where" items={items} value={value} onChange={setValue} />;
}

const radio = (name: string) => screen.getByRole('radio', { name });

describe('a radio Segmented’s keys', () => {
  it('is one Tab stop, on the chosen choice', () => {
    render(<Harness />);
    expect(items.map((it) => radio(it.label).tabIndex)).toEqual([-1, 0, -1]);
  });

  it('moves and picks with arrows, Home and End, passing over a disabled choice', () => {
    render(<Harness />);
    const press = (from: string, key: string, to: string) => {
      expect(fireEvent.keyDown(radio(from), { key })).toBe(false);
      expect(radio(to)).toHaveFocus();
      expect(radio(to)).toBeChecked();
      expect(radio(to).tabIndex).toBe(0);
    };
    press('B', 'ArrowRight', 'C');
    press('C', 'ArrowRight', 'B');
    press('B', 'ArrowLeft', 'C');
    press('C', 'Home', 'B');
    press('B', 'End', 'C');
    expect(fireEvent.keyDown(radio('C'), { key: 'x' })).toBe(true);
  });
});
