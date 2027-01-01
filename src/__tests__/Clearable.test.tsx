import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import Clearable from '../components/Clearable';
import { PlayersBox } from '../components/FilterBar/FilterOptions';
import { FilterProvider } from '../context/FilterContext';
import { LockedFiltersContext } from '../context/pollContext';

// The phone's × in a text field.

function Field() {
  const [value, setValue] = useState('');
  return (
    <Clearable>
      <input aria-label="Name" value={value} onChange={(e) => setValue(e.target.value)} />
    </Clearable>
  );
}

const clearButton = () => screen.queryByRole('button', { name: 'Clear text' });

function box(url = '/', players = false) {
  return render(
    <LockedFiltersContext value={{ players, duration: false, exactMins: 0, keywords: new Set(), labels: [] }}>
      <MemoryRouter initialEntries={[url]}>
        <FilterProvider>
          <PlayersBox />
        </FilterProvider>
      </MemoryRouter>
    </LockedFiltersContext>,
  );
}

describe('the sheet’s player count', () => {
  it('has the × only once a number is in, and it puts Any back', () => {
    box();
    const field = screen.getByRole('textbox', { name: 'Number of players' });
    expect(clearButton()).not.toBeInTheDocument();
    fireEvent.change(field, { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear text' }));
    expect(field).toHaveValue('');
    expect(clearButton()).not.toBeInTheDocument();
  });

  it.each([
    ['the search names the count', '/?p=3&q=4+players', false],
    ['the count is locked', '/?p=3', true],
  ])('has no × while %s', (_when, url, locked) => {
    box(url, locked);
    expect(screen.getByRole('textbox', { name: 'Number of players' })).not.toHaveValue('');
    expect(clearButton()).not.toBeInTheDocument();
  });
});

describe('Clearable', () => {
  it.each([
    ['disabled', <input key="d" aria-label="Name" value="Azul" disabled readOnly={false} onChange={() => {}} />],
    ['read-only', <input key="r" aria-label="Name" value="Azul" readOnly />],
  ])('has no × on a %s field', (_kind, field) => {
    render(<Clearable>{field}</Clearable>);
    expect(clearButton()).not.toBeInTheDocument();
  });

  it('reads the field in a label round it', () => {
    render(
      <Clearable>
        <label>
          <input aria-label="Name" value="Azul" onChange={() => {}} />
        </label>
      </Clearable>,
    );
    expect(clearButton()).toBeInTheDocument();
  });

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
