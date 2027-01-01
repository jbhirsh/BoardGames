import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import Clearable from '../components/Clearable';

// The phone's × in a text field.

function Field() {
  const [value, setValue] = useState('');
  return (
    <Clearable value={value} onClear={() => setValue('')}>
      <input aria-label="Name" value={value} onChange={(e) => setValue(e.target.value)} />
    </Clearable>
  );
}

describe('Clearable', () => {
  it('offers the × only while the field holds something, empties it and keeps the field focused', () => {
    render(<Field />);
    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(screen.queryByRole('button', { name: 'Clear text' })).not.toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Azul' } });
    const clear = screen.getByRole('button', { name: 'Clear text' });
    // The press is held, so the field never loses focus to the button.
    expect(fireEvent.mouseDown(clear)).toBe(false);
    fireEvent.click(clear);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(clear).not.toBeInTheDocument();
  });
});
