import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RadioOptions from '../components/FilterBar/RadioOptions';

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
] as const;

const setup = (selected: string, menu = false) => {
  const onSelect = vi.fn();
  render(<RadioOptions label="Pick" options={OPTIONS} selected={selected} onSelect={onSelect} menu={menu} />);
  return { onSelect, radios: screen.getAllByRole('radio') };
};

describe('RadioOptions', () => {
  it('checks only the selected option and makes it the one Tab stop', () => {
    const { radios } = setup('c');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('puts the Tab stop on the second option when it is the chosen one', () => {
    const { radios } = setup('b');
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('puts the Tab stop on the first option when none is chosen', () => {
    const { radios } = setup('zzz');
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
  });

  it('picks on click and moves focus, without picking, on the arrow keys', () => {
    const { radios, onSelect } = setup('a');
    radios[0].focus();
    expect(fireEvent.keyDown(radios[0], { key: 'ArrowDown' })).toBe(false);
    expect(radios[1]).toHaveFocus();
    expect(fireEvent.keyDown(radios[1], { key: 'End' })).toBe(false);
    expect(radios[2]).toHaveFocus();
    expect(fireEvent.keyDown(radios[2], { key: 'ArrowRight' })).toBe(false);
    expect(radios[0]).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(radios[2]);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('c');
  });

  it('leaves a key that does not move alone', () => {
    const { radios } = setup('a');
    radios[0].focus();
    expect(fireEvent.keyDown(radios[0], { key: 'x' })).toBe(true);
    expect(radios[0]).toHaveFocus();
  });

  it('draws a round mark in a plain group and a tick in a menu', () => {
    const { radios } = setup('b');
    expect(radios.every((r) => r.querySelector('svg') === null)).toBe(true);
    expect(radios.map((r) => r.firstElementChild?.tagName)).toEqual(['SPAN', 'SPAN', 'SPAN']);
    expect(radios.map((r) => r.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('ticks only the chosen row of a menu', () => {
    document.body.innerHTML = '';
    const { radios } = setup('b', true);
    expect(radios.map((r) => r.querySelector('svg') !== null)).toEqual([false, true, false]);
    expect(radios.map((r) => r.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('is a plain group when not told it is a menu: the label sits beside a mark, not a tick', () => {
    render(<RadioOptions label="Pick" options={OPTIONS} selected="a" onSelect={() => {}} />);
    const radios = screen.getAllByRole('radio');
    expect(radios[0].querySelector('svg')).toBeNull();
    expect(radios[0].querySelectorAll('span')).toHaveLength(1);
  });
});
