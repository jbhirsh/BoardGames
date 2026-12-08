import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import StepperSheet from '../components/StepperSheet';

function renderSheet(low: Partial<{ value: number; step: number; min: number; max: number }> = {}, high = {}) {
  const onLow = vi.fn();
  const onHigh = vi.fn();
  render(
    <StepperSheet
      title="Players"
      low={{ label: 'Fewest', value: 2, step: 1, min: 1, max: 4, onChange: onLow, ...low }}
      high={{ label: 'Most', value: 4, step: 1, min: 2, max: 8, onChange: onHigh, ...high }}
      onClose={() => {}}
    />,
  );
  return { onLow, onHigh };
}

const group = (name: string) => within(screen.getByRole('group', { name }));

describe('StepperSheet', () => {
  it('shows each number and steps it by its own step, clamped to its range', () => {
    const { onLow, onHigh } = renderSheet({ value: 3, step: 5, max: 4 }, { value: 7, step: 5, min: 2 });
    expect(group('Fewest').getByRole('status')).toHaveTextContent('3');
    expect(group('Most').getByRole('status')).toHaveTextContent('7');
    fireEvent.click(group('Fewest').getByRole('button', { name: 'More fewest' }));
    expect(onLow).toHaveBeenLastCalledWith(4);
    fireEvent.click(group('Fewest').getByRole('button', { name: 'Less fewest' }));
    expect(onLow).toHaveBeenLastCalledWith(1);
    fireEvent.click(group('Most').getByRole('button', { name: 'More most' }));
    expect(onHigh).toHaveBeenLastCalledWith(8);
    fireEvent.click(group('Most').getByRole('button', { name: 'Less most' }));
    expect(onHigh).toHaveBeenLastCalledWith(2);
  });

  it('disables Less at the minimum and More at the maximum, and only there', () => {
    renderSheet({ value: 1 }, { value: 8 });
    expect(group('Fewest').getByRole('button', { name: 'Less fewest' })).toBeDisabled();
    expect(group('Fewest').getByRole('button', { name: 'More fewest' })).toBeEnabled();
    expect(group('Most').getByRole('button', { name: 'More most' })).toBeDisabled();
    expect(group('Most').getByRole('button', { name: 'Less most' })).toBeEnabled();
  });

  it('keeps both buttons live one step inside the range', () => {
    renderSheet({ value: 2, min: 1, max: 3 });
    expect(group('Fewest').getByRole('button', { name: 'Less fewest' })).toBeEnabled();
    expect(group('Fewest').getByRole('button', { name: 'More fewest' })).toBeEnabled();
  });
});
