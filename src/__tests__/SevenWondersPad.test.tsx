import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SevenWondersPad from '../components/SevenWondersPad';

// 7 Wonders' score pad: what its form and Results sheet draw, and which
// saved games it takes back. Its scoring is in sevenWonders.test.ts.

const KEY = 'gameroom:score:7-wonders';
const FIELDS = ['military', 'coins', 'wonder', 'civilian', 'tablets', 'compasses', 'gears', 'commercial', 'guilds'];
const blankPlayer = (id: number, name: string, over: Record<string, string> = {}) => ({
  id,
  name,
  ...Object.fromEntries(FIELDS.map((f) => [f, ''])),
  ...over,
});

const renderPad = () =>
  render(
    <MemoryRouter>
      <SevenWondersPad />
    </MemoryRouter>,
  );
const type = (id: string, value: string) =>
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
const labelOf = (id: string) => document.querySelector(`label[for="${id}"]`) as HTMLElement;

beforeEach(() => localStorage.clear());

describe('SevenWondersPad', () => {
  it('draws each category with its own icon, in its own colour', () => {
    renderPad();
    const colours: Record<string, string> = {
      'sc-military': '#d44',
      'sc-coins': '#c90',
      'sc-wonder': '#a87b4f',
      'sc-civilian': '#3b82f6',
      'sc-commercial': '#ca8a04',
      'sc-guilds': '#8b5cf6',
    };
    const drawn = new Set<string>();
    for (const [id, colour] of Object.entries(colours)) {
      const icon = labelOf(id).querySelector('span.inline-flex') as HTMLElement;
      expect(icon).toHaveStyle({ color: colour });
      const svg = icon.querySelector('svg')!;
      expect(svg.children.length).toBeGreaterThan(0);
      drawn.add(svg.innerHTML);
    }
    // No two categories share a picture.
    expect(drawn.size).toBe(6);
  });

  it('draws Science and its three symbols in the science green', () => {
    renderPad();
    const science = screen.getByText('Science (Green)').closest('.sc-label')!;
    const icon = science.querySelector('span.inline-flex') as HTMLElement;
    expect(icon).toHaveStyle({ color: '#22c55e' });
    expect(icon.querySelector('svg')!.children.length).toBeGreaterThan(0);
    for (const id of ['sc-tablets', 'sc-compasses', 'sc-gears']) {
      expect(labelOf(id)).toHaveStyle({ color: '#22c55e' });
    }
  });

  it('draws each row of the Results sheet with its category’s icon and colour', () => {
    renderPad();
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    const rows = within(screen.getByRole('table')).getAllByRole('rowheader');
    const colours: Record<string, string> = {
      Military: '#d44',
      Treasury: '#c90',
      Wonder: '#a87b4f',
      Civilian: '#3b82f6',
      Science: '#22c55e',
      Commercial: '#ca8a04',
      Guilds: '#8b5cf6',
    };
    const labelled = rows.filter((r) => colours[r.textContent!.trim()]);
    expect(labelled.map((r) => r.textContent!.trim())).toEqual(Object.keys(colours));
    for (const row of labelled) {
      const icon = row.querySelector('span.inline-flex') as HTMLElement;
      expect(icon).toHaveStyle({ color: colours[row.textContent!.trim()] });
      expect(icon.querySelector('svg')!.children.length).toBeGreaterThan(0);
    }
  });

  it('says nothing of ties, and crowns nobody, before anyone has scored', () => {
    renderPad();
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    const rule = screen.getByText('A tie on points goes to the player with more coins.');
    expect(Array.from(rule.parentElement!.querySelectorAll('p')).map((p) => p.textContent)).toEqual([rule.textContent]);
    expect(screen.getByRole('table')).not.toHaveTextContent('1st');
  });

  it('crowns a winner as soon as one player has scored, though another has not', () => {
    renderPad();
    type('sc-military', '3');
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByRole('table')).toHaveTextContent('1st');
    expect(screen.getByRole('table')).toHaveTextContent('2nd');
  });

  it('takes back a saved game whose every box is a number, and starts afresh from one that has a bad box', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ players: [blankPlayer(0, 'Ana', { gears: '2' }), blankPlayer(1, 'Bo')], active: 0 }),
    );
    const kept = renderPad();
    expect(screen.getByRole('button', { name: 'Ana' })).toBeInTheDocument();
    kept.unmount();

    localStorage.setItem(
      KEY,
      JSON.stringify({ players: [blankPlayer(0, 'Ana', { gears: 'x' }), blankPlayer(1, 'Bo')], active: 0 }),
    );
    renderPad();
    expect(screen.queryByRole('button', { name: 'Ana' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Player 1' })).toBeInTheDocument();
  });
});
