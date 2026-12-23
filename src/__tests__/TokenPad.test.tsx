import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import TokenPad from '../components/TokenPad';

// components/TokenPad.tsx: Love Letter's setup step. Its scoring is loveLetter.test.ts's and scorePads.test.tsx's.

const mount = () =>
  render(
    <MemoryRouter>
      <TokenPad game="love-letter" />
    </MemoryRouter>,
  );

beforeEach(() => localStorage.clear());

describe('the Love Letter setup', () => {
  it('shows the Scoring Rules once, under Start', () => {
    mount();
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    const start = screen.getByRole('button', { name: 'Start' });
    expect(start.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the name typed for a seat', () => {
    mount();
    fireEvent.change(screen.getByLabelText('Player 2 name'), { target: { value: 'Bo' } });
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('');
    expect(screen.getByLabelText('Player 2 name')).toHaveValue('Bo');
  });
});
