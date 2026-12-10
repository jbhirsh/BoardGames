import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ScoreCards from '../components/ScoreCards';
import { TEAM_TEXT } from '../components/timerClasses';

const cards = [
  { name: 'Ana', score: 12 },
  { name: 'Ben', score: 7, active: true },
  { name: 'Cy', score: 3, leads: true, note: <span>2 bags</span> },
];

const items = () => within(screen.getByRole('list')).getAllByRole('listitem');

describe('ScoreCards', () => {
  it('shows each name and score, the list named for its pad', () => {
    render(<ScoreCards cards={cards} label="Players" />);
    expect(screen.getByRole('list', { name: 'Players' })).toBeInTheDocument();
    expect(items().map((li) => li.textContent)).toEqual(['Ana 12', 'Ben 7', 'Cy2 bags 3']);
  });

  it('is called Scores unless the pad names it', () => {
    render(<ScoreCards cards={cards} />);
    expect(screen.getByRole('list', { name: 'Scores' })).toBeInTheDocument();
  });

  it('gives each card its own colour, in turn, round again after the sixth', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ name: `P${i}`, score: i }));
    render(<ScoreCards cards={many} />);
    const tone = (name: string) => screen.getByText(name).className;
    many.forEach((c, i) => expect(tone(c.name)).toContain(TEAM_TEXT[i % TEAM_TEXT.length]));
    expect(tone('P6')).toContain(TEAM_TEXT[0]);
  });

  it('shades and crowns a leader, lights the active card, and crowns a winner without shading', () => {
    render(<ScoreCards cards={[...cards, { name: 'Di', score: 1, crown: true }]} onSelect={undefined} />);
    const [ana, ben, cy, di] = items().map((li) => li.firstElementChild!);
    expect(cy).toHaveClass('sc-win');
    expect(ben).toHaveClass('bg-blue/12');
    expect(ben).not.toHaveClass('sc-win');
    expect(ana).not.toHaveClass('sc-win');
    expect(ana.querySelector('svg')).toBeNull();
    expect(cy.querySelector('svg')).not.toBeNull();
    expect(di.querySelector('svg')).not.toBeNull();
    expect(di).not.toHaveClass('sc-win');
  });

  it('reads as text with no handler: a score is said with its name', () => {
    render(<ScoreCards cards={cards} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ana: 12')).toBeInTheDocument();
  });

  it('makes each card a button with a handler, pressed when active, and tells which was picked', () => {
    const onSelect = vi.fn();
    render(<ScoreCards cards={cards} onSelect={onSelect} />);
    const ana = screen.getByRole('button', { name: /^Ana / });
    expect(ana).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /^Ben / })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Ben / })).toHaveClass('active');
    expect(ana).not.toHaveClass('active');
    fireEvent.click(ana);
    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it("names a button with the score's unit when it has one, and by its text when not", () => {
    render(
      <ScoreCards
        cards={[
          { name: 'Ana', score: 12, description: '12 VP' },
          { name: 'Ben', score: 7 },
        ]}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ana 12 VP' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ben 7' })).toBeInTheDocument();
  });
});
