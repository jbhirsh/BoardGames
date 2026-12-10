import { describe, it, expect, afterEach, beforeEach, vi, type Mock } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PlayerScorePad, { type PadPlayer } from '../components/PlayerScorePad';

interface Pl extends PadPlayer {
  score: string;
}
const KEY = 'pad-mutants';

function Pad() {
  return (
    <PlayerScorePad<Pl>
      storageKey={KEY}
      minPlayers={2}
      maxPlayers={4}
      blank={() => ({ score: '' })}
      valid={(r) => typeof r.score === 'string'}
      hasScores={(p) => p.score !== ''}
      form={(p, update) => (
        <input aria-label="Score" value={p.score} onChange={(e) => update({ score: e.target.value })} />
      )}
      total={(p) => Number(p.score || 0)}
      unit="pts"
      results={(players) => <p>{players.map((p) => p.name).join('+')}</p>}
    />
  );
}
const lit = () =>
  within(screen.getByRole('list', { name: 'Players' }))
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.querySelector('span span')?.textContent);

describe('PlayerScorePad: Undo, exactly', () => {
  let scroll: Mock<Element['scrollIntoView']>;
  let focus: Mock<HTMLElement['focus']>;
  beforeEach(() => {
    scroll = vi.fn<Element['scrollIntoView']>();
    Element.prototype.scrollIntoView = scroll;
    focus = vi.spyOn(HTMLElement.prototype, 'focus');
    localStorage.setItem(
      KEY,
      JSON.stringify({
        players: [1, 2, 3].map((id) => ({ id, name: `P${id}`, score: '' })),
        active: 2,
        started: true,
      }),
    );
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    localStorage.clear();
  });

  it('takes the phone back one player, to the top of their form', () => {
    render(<Pad />);
    expect(lit()).toEqual(['P3']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(lit()).toEqual(['P2']);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(lit()).toEqual(['P1']);
  });

  it('takes the phone back from the results to the last player', () => {
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'See results' }));
    scroll.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(lit()).toEqual(['P3']);
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
