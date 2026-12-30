import { fireEvent, render, screen } from '@testing-library/react';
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
