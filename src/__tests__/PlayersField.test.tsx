import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import PlayersField from '../components/FilterBar/PlayersField';
import { FilterProvider } from '../context/FilterContext';

const renderField = (props: { className?: string } = {}, url = '/') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <PlayersField {...props} />
      </FilterProvider>
    </MemoryRouter>,
  );

describe('PlayersField', () => {
  it('is a labelled field: the word Players beside an Any box, not a menu', () => {
    const { container } = renderField();
    const input = screen.getByRole('textbox', { name: 'Number of players' });
    expect(input).toHaveAttribute('placeholder', 'Any');
    expect(input).toHaveValue('');
    expect(container.querySelector('label')).toHaveTextContent('Players');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('puts the typed count in the box, any number to 99, and clears back to Any', () => {
    renderField();
    const input = screen.getByRole('textbox', { name: 'Number of players' });
    fireEvent.change(input, { target: { value: '4' } });
    expect(input).toHaveValue('4');
    fireEvent.change(input, { target: { value: '30' } });
    expect(input).toHaveValue('30');
    fireEvent.change(input, { target: { value: '60' } });
    expect(input).toHaveValue('60');
    fireEvent.change(input, { target: { value: '150' } });
    expect(input).toHaveValue('99');
    fireEvent.change(input, { target: { value: 'x' } });
    expect(input).toHaveValue('');
  });

  it('shows a count from the link, while the pill itself stays unmarked', () => {
    const { container } = renderField({}, '/?p=3');
    expect(screen.getByRole('textbox', { name: 'Number of players' })).toHaveValue('3');
    expect(container.querySelector('label')).not.toHaveClass('active');
  });

  it('wears the class it is given on its wrapper, which sizes the pill', () => {
    const { container } = renderField({ className: 'w-40' });
    expect(container.querySelector('label')?.parentElement).toHaveClass('w-40');
  });

  it('wears no stray class when it is given none', () => {
    const { container } = renderField();
    expect(container.querySelector('label')?.className).not.toContain('undefined');
  });
});

describe('PlayersField number pad', () => {
  it('opens under the field on focus and sets the count from its keys', () => {
    renderField();
    expect(screen.queryByRole('group', { name: 'Number of players pad' })).toBeNull();
    const input = screen.getByRole('textbox', { name: 'Number of players' });
    fireEvent.focus(input);
    const pad = screen.getByRole('group', { name: 'Number of players pad' });
    fireEvent.click(within(pad).getByRole('button', { name: '4' }));
    expect(input).toHaveValue('4');
    expect(within(pad).getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(pad).getByRole('button', { name: '9' }));
    expect(input).toHaveValue('9');
  });

  it('builds 10 from 1 then 0, deletes back to 1 then Any, and Any clears', () => {
    renderField();
    const input = screen.getByRole('textbox', { name: 'Number of players' });
    fireEvent.focus(input);
    const pad = screen.getByRole('group', { name: 'Number of players pad' });
    fireEvent.click(within(pad).getByRole('button', { name: '1' }));
    fireEvent.click(within(pad).getByRole('button', { name: '0' }));
    expect(input).toHaveValue('10');
    fireEvent.click(within(pad).getByRole('button', { name: 'Delete' }));
    expect(input).toHaveValue('1');
    fireEvent.click(within(pad).getByRole('button', { name: 'Delete' }));
    expect(input).toHaveValue('');
    fireEvent.click(within(pad).getByRole('button', { name: '6' }));
    fireEvent.click(within(pad).getByRole('button', { name: 'Any' }));
    expect(input).toHaveValue('');
  });

  it('keeps every part of the pad, its keys, padding and gaps, from taking focus', () => {
    renderField();
    fireEvent.focus(screen.getByRole('textbox', { name: 'Number of players' }));
    const pad = screen.getByRole('group', { name: 'Number of players pad' });
    expect(fireEvent.mouseDown(within(pad).getByRole('button', { name: '2' }))).toBe(false);
    expect(fireEvent.mouseDown(pad)).toBe(false);
  });

  it('selects the count after a key, so a typed digit replaces it', () => {
    renderField();
    const input: HTMLInputElement = screen.getByRole('textbox', { name: 'Number of players' });
    act(() => input.focus());
    const pad = screen.getByRole('group', { name: 'Number of players pad' });
    fireEvent.click(within(pad).getByRole('button', { name: '2' }));
    expect(input).toHaveValue('2');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 1]);
  });

  it('follows a typed count and shuts on Enter, Escape, a tap outside and tabbing away', () => {
    renderField();
    const input = screen.getByRole('textbox', { name: 'Number of players' });
    const shut = () => expect(screen.queryByRole('group', { name: 'Number of players pad' })).toBeNull();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '3' } });
    expect(
      within(screen.getByRole('group', { name: 'Number of players pad' })).getByRole('button', { name: '3' }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    shut();
    fireEvent.click(input);
    expect(screen.getByRole('group', { name: 'Number of players pad' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    shut();
    fireEvent.focus(input);
    fireEvent.mouseDown(document.body);
    shut();
    fireEvent.focus(input);
    fireEvent.blur(input, { relatedTarget: document.body });
    shut();
    fireEvent.focus(input);
    fireEvent.blur(input, { relatedTarget: null });
    shut();
  });
});
