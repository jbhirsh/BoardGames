import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoringRules from '../components/ScoringRules';

describe('the Scoring Rules card', () => {
  const open = (text: string) => {
    render(
      <MemoryRouter>
        <ScoringRules lines={[{ text }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
  };

  it('draws what is between stars in blue, of any length, and the rest plain', () => {
    open('With **12** players, at least **3** right');
    const blue = screen.getAllByText(/^\d+$/, { selector: 'b' });
    expect(blue.map((b) => b.textContent)).toEqual(['12', '3']);
    blue.forEach((b) => expect(b).toHaveClass('text-blue'));
    expect(screen.getByText(/players, at least/)).toHaveTextContent('With 12 players, at least 3 right');
  });

  it('shows a line with no stars as it is', () => {
    open('Most cards wins');
    expect(screen.getByText('Most cards wins')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('draws nothing for no lines', () => {
    render(
      <MemoryRouter>
        <ScoringRules lines={[]} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('region')).toBeNull();
  });
});
