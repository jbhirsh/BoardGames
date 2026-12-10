import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDeleteDialog from '../components/ConfirmDeleteDialog';

describe('ConfirmDeleteDialog', () => {
  it('is a modal alert dialog the sheet can focus itself, named and described by its words', () => {
    render(<ConfirmDeleteDialog name="Azul" busy={false} onDelete={vi.fn()} onKeep={vi.fn()} />);
    const dialog = screen.getByRole('alertdialog', { name: 'Delete Azul?' });
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog).toHaveAccessibleDescription(/can't be undone/);
  });
});
