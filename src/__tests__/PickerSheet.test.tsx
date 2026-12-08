import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PickerSheet from '../components/PickerSheet';

describe('PickerSheet', () => {
  it('is a modal dialog named by its heading, focusable by script only', () => {
    render(
      <PickerSheet title="Keywords" onClose={() => {}}>
        <p>Rows</p>
      </PickerSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Keywords' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('heading', { level: 3, name: 'Keywords' })).toBeInTheDocument();
    expect(dialog).toContainElement(screen.getByText('Rows'));
  });

  it('closes from Done, the ✕ and Escape, and has no Done when asked not to', () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <PickerSheet title="Keywords" onClose={onClose}>
        <p>Rows</p>
      </PickerSheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Keywords' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
    render(
      <PickerSheet title="Keywords" onClose={onClose} done={false}>
        <p>Rows</p>
      </PickerSheet>,
    );
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });
});
