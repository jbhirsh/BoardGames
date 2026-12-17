import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CalculatorNote from '../components/CalculatorNote';
import type { NoteCalculator } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';

// components/CalculatorNote.tsx (#517): what a game with no playable Score
// Calculator shows in its place.

const NONE: NoteCalculator = { type: 'none', why: 'A co-op: everyone wins or loses together.', sources: [] };
const CUSTOM: NoteCalculator = {
  type: 'needs-custom',
  reason: 'It scores each expedition twice',
  sources: [{ book: 0, page: 12, quote: 'Each expedition scores twice.' }],
};
const LINES: RuleLine[] = [{ text: 'Each expedition scores its cards.', page: 3 }];

const show = (calculator: NoteCalculator, ruleLines: RuleLine[] = []) =>
  render(
    <MemoryRouter>
      <CalculatorNote game="Lost Cities" slug="lost-cities" calculator={calculator} ruleLines={ruleLines} />
    </MemoryRouter>,
  );

describe('CalculatorNote', () => {
  it('says why a game has no calculator, with no link to open an issue', () => {
    show(NONE);
    expect(screen.getByRole('status')).toHaveTextContent('A co-op: everyone wins or loses together.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says what a custom calculator needs, with the two marks in a link that opens a prefilled issue', () => {
    show(CUSTOM);
    expect(screen.getByRole('status')).toHaveTextContent('It scores each expedition twice');
    const link = screen.getByRole('link', { name: 'Open issue' });
    expect(link.querySelectorAll('svg')).toHaveLength(2);
    expect(link).toHaveClass('mt-3', 'self-end');
    const url = new URL(link.getAttribute('href') ?? '');
    expect(url.searchParams.get('title')).toBe('Lost Cities: Custom Score Calculator');
    expect(url.searchParams.get('body')).toContain('Its rulebook scores it on page 12');
  });

  it('asks for an issue without a page when the reason names none', () => {
    show({ type: 'needs-custom', reason: 'It scores by hand.', sources: [] });
    const url = new URL(screen.getByRole('link', { name: 'Open issue' }).getAttribute('href') ?? '');
    expect(url.searchParams.get('body')).toContain('No generic calculator fits how its rulebook scores.');
  });

  it('folds the Scoring Rules under the note only when the game has rule lines', () => {
    const { unmount } = show(CUSTOM);
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
    unmount();
    show(NONE, LINES);
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });
});
