import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import RulesLink from '../components/RulesLink';
import { FilterProvider } from '../context/FilterContext';
import { quickGame } from './testData';
import type { Game } from '../data/types';

function renderLink(game: Game) {
  const onRow = vi.fn();
  render(
    <MemoryRouter>
      <FilterProvider>
        <div onClick={onRow} role="presentation">
          <RulesLink game={game} className="mine" />
        </div>
      </FilterProvider>
    </MemoryRouter>,
  );
  return onRow;
}

describe('RulesLink', () => {
  it('plays a game with a rulebook, named for it, without toggling the row it sits in', () => {
    const onRow = renderLink({ ...quickGame, rules: '/rules/quick.pdf' });
    const link = screen.getByRole('link', { name: `Play ${quickGame.name}` });
    expect(link).toHaveAttribute('title', `Play ${quickGame.name}`);
    expect(link).toHaveClass('mine');
    expect(link).toHaveAttribute('href', expect.stringContaining('/rules/'));
    expect(link).not.toHaveAttribute('target');
    expect(link).toHaveTextContent('Play');
    fireEvent.click(link);
    expect(onRow).not.toHaveBeenCalled();
  });

  it('searches for the rules of a game with none, in a new tab', () => {
    renderLink({ ...quickGame, rules: undefined });
    const link = screen.getByRole('link', { name: `Rules for ${quickGame.name}` });
    expect(link).toHaveAttribute('title', `Rules for ${quickGame.name}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveClass('mine');
    expect(link).toHaveTextContent('Rules');
    expect(link).not.toHaveTextContent('Play');
  });
});
