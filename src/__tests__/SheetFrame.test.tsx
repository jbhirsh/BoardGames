import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SheetFrame from '../components/SheetFrame';

describe('SheetFrame', () => {
  it('is a modal dialog named by its label, focusable by script only, around its children', () => {
    render(
      <SheetFrame label="Add a game" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Add a game' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog).toContainElement(screen.getByText('Inside'));
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <SheetFrame label="Add a game" onClose={onClose}>
        <p>Inside</p>
      </SheetFrame>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
