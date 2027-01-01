import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import VoterNameSheet from '../components/VoterNameSheet';

function renderSheet(initial = '') {
  const onName = vi.fn();
  const onClose = vi.fn();
  render(<VoterNameSheet initial={initial} action="Vote" onName={onName} onClose={onClose} />);
  return { onName, onClose };
}

const field = () => screen.getByLabelText('Your first name (optional)');
const form = () => field().closest('form')!;

describe('VoterNameSheet', () => {
  it('asks who is voting, starting from the name it has', () => {
    renderSheet('Alex');
    expect(screen.getByRole('dialog', { name: "Who's voting?" })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: "Who's voting?" })).toBeInTheDocument();
    expect(field()).toHaveValue('Alex');
    expect(field()).toHaveAttribute('maxlength', '30');
    expect(field()).toHaveAttribute('autocomplete', 'given-name');
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: 'Vote' })).toHaveAttribute('type', 'submit');
  });

  it('hands over the trimmed name and closes', () => {
    const { onName, onClose } = renderSheet();
    fireEvent.change(field(), { target: { value: '  Sam  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }));
    expect(onName).toHaveBeenCalledWith('Sam');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the page from reloading on submit', () => {
    renderSheet('Alex');
    expect(fireEvent.submit(form())).toBe(false);
  });

  it('refuses a name that is not a first name, marking the field until it is edited', () => {
    const { onName, onClose } = renderSheet();
    fireEvent.change(field(), { target: { value: 'a@b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Use a first name: letters, numbers, spaces and . ' - (up to 30).",
    );
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(onName).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: 'ab' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it('says what a blank name does, and hands one over as an anonymous vote', () => {
    const { onName, onClose } = renderSheet('Alex');
    expect(field()).toHaveAccessibleDescription(
      "Leave it blank to vote anonymously. If you're the only anonymous voter, we will swap everyone's names for Clue characters.",
    );
    fireEvent.change(field(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }));
    expect(onName).toHaveBeenCalledWith('');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes with Not now, giving no name', () => {
    const { onName, onClose } = renderSheet('Alex');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onName).not.toHaveBeenCalled();
  });
});
