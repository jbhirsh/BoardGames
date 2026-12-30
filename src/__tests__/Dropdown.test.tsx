import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Dropdown from '../components/FilterBar/Dropdown';

function renderDropdown(props: { isOpen: boolean; fill?: boolean; valued?: boolean }) {
  const onToggle = vi.fn();
  render(
    <>
      <button type="button">Elsewhere</button>
      <Dropdown id="d" label="Thing" isActive={false} onToggle={onToggle} {...props}>
        <button type="button">Inside</button>
      </Dropdown>
    </>,
  );
  return { onToggle, pill: screen.getByRole('button', { name: 'Thing' }) };
}

describe('Dropdown', () => {
  it('asks to shut when a click lands outside it while open, and does nothing while shut', () => {
    const open = renderDropdown({ isOpen: true });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(open.onToggle).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Inside' }));
    expect(open.onToggle).toHaveBeenCalledTimes(1);
  });

  it('does not ask to open when a click lands outside it while shut', () => {
    const { onToggle } = renderDropdown({ isOpen: false });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('shuts when focus moves out of it, but not within it or to nothing', () => {
    const { onToggle, pill } = renderDropdown({ isOpen: true });
    fireEvent.blur(pill, { relatedTarget: screen.getByRole('button', { name: 'Inside' }) });
    fireEvent.blur(pill, { relatedTarget: null });
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.blur(pill, { relatedTarget: screen.getByRole('button', { name: 'Elsewhere' }) });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('does not ask to open when focus moves out of it while shut', () => {
    const { onToggle, pill } = renderDropdown({ isOpen: false });
    fireEvent.blur(pill, { relatedTarget: screen.getByRole('button', { name: 'Elsewhere' }) });
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('shuts on Escape, handing focus back to its pill', () => {
    const { onToggle, pill } = renderDropdown({ isOpen: true });
    screen.getByRole('button', { name: 'Inside' }).focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(pill).toHaveFocus();
  });

  it('stretches its pill only when told to, and blues its caret only for a value', () => {
    const plain = renderDropdown({ isOpen: false });
    expect(plain.pill).not.toHaveClass('w-full');
    expect(plain.pill.querySelector('svg')).toHaveClass('text-text3');
    document.body.innerHTML = '';
    const set = renderDropdown({ isOpen: false, fill: true, valued: true });
    expect(set.pill).toHaveClass('w-full');
    expect(set.pill.querySelector('svg')).toHaveClass('text-blue');
  });
});
