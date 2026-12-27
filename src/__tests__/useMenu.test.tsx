import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { useMenu } from '../hooks/useMenu';

// hooks/useMenu.ts: what closes a small menu, and what a dialog over it leaves alone.

function Menu({ dialog }: { dialog: 'over' | 'around' | null }) {
  const { open, setOpen, wrap, button } = useMenu();
  const menu = (
    <div ref={wrap}>
      <button type="button" ref={button} onClick={() => setOpen(!open)}>
        Menu
      </button>
      {open && <p>Open</p>}
      {/* A sheet opened from inside the menu, portalled to the body as SheetFrame does. */}
      {open &&
        dialog === 'over' &&
        createPortal(
          <div role="dialog" aria-label="Sure?">
            <button type="button">Yes</button>
          </div>,
          document.body,
        )}
    </div>
  );
  return (
    <>
      <button type="button">Elsewhere</button>
      {dialog === 'around' ? (
        <div role="dialog" aria-label="Sheet">
          {menu}
          <button type="button">In the sheet</button>
        </div>
      ) : (
        menu
      )}
    </>
  );
}

const pressed = (name: string) => fireEvent.pointerDown(screen.getByRole('button', { name }));

describe('useMenu', () => {
  it('closes on a press outside or Escape', () => {
    render(<Menu dialog={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    pressed('Elsewhere');
    expect(screen.queryByText('Open')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(screen.queryByText('Open')).not.toBeInTheDocument();
  });

  it('stays open for a press or Escape in a dialog opened over it', () => {
    render(<Menu dialog="over" />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    pressed('Yes');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Yes' }), { key: 'Escape' });
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  it('still closes for a press elsewhere in a dialog that holds the menu', () => {
    render(<Menu dialog="around" />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    pressed('In the sheet');
    expect(screen.queryByText('Open')).not.toBeInTheDocument();
  });
});

describe('Escape on a menu inside a sheet', () => {
  it('closes the menu and goes no further, so the sheet stays', () => {
    const sheetHeard = vi.fn();
    window.addEventListener('keydown', sheetHeard);
    render(<Menu dialog={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Menu' }), { key: 'Escape' });
    expect(screen.queryByText('Open')).not.toBeInTheDocument();
    expect(sheetHeard).not.toHaveBeenCalled();
    // With the menu shut, the next Escape is the sheet's.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Menu' }), { key: 'Escape' });
    expect(sheetHeard).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', sheetHeard);
  });
});
