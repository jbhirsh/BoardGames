import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router';
import SevenWondersPad from '../components/SevenWondersPad';
import { mountPad, showResults } from './helpers/startPad';
import { CollectionFixture } from './helpers/GamesFixture';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';
import type { ScoringJson } from '../data/gameCards';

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

const renderPad = (start = true) =>
  mountPad(
    <CollectionFixture>
      <MemoryRouter>
        <SevenWondersPad />
      </MemoryRouter>
    </CollectionFixture>,
    { start },
  );
const type = (id: string, value: string) =>
  fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
const labelOf = (id: string) => document.querySelector(`label[for="${id}"]`) as HTMLElement;

beforeEach(() => localStorage.clear());

describe('SevenWondersPad', () => {
  it('softens the outlines: VP boxes to 60% of their colour, the coins and science entry boxes to 40%', () => {
    renderPad();
    // A box with a unit is drawn by the wrapper round its input; a bare one by the input itself.
    const box = (id: string) => {
      const el = document.getElementById(id)!;
      return (el.closest('.sc-field') ?? el) as HTMLElement;
    };
    const mix = (id: string) => box(id).style.getPropertyValue('--box-color');
    expect(mix('sc-military')).toBe('color-mix(in srgb, #d44 60%, var(--color-field))');
    expect(mix('sc-coins')).toBe('color-mix(in srgb, #c90 40%, var(--color-field))');
    expect(mix('sc-tablets')).toBe('color-mix(in srgb, var(--color-science) 40%, var(--color-field))');
    expect(mix('sc-coins-vp')).toBe('color-mix(in srgb, #c90 60%, var(--color-field))');
    expect(mix('sc-science-vp')).toBe('color-mix(in srgb, var(--color-science) 60%, var(--color-field))');
  });

  it('works out points in a box of its own for Treasury and Science only', () => {
    renderPad();
    expect(document.querySelectorAll('[id$="-vp"]').length).toBe(2);
    expect(document.getElementById('sc-military-vp')).toBeNull();
  });

  it('draws the coins icon and the science icons smaller than the other categories’', () => {
    renderPad();
    const iconOf = (id: string) => labelOf(id).querySelector('svg')!;
    expect(iconOf('sc-coins')).toHaveClass('size-4');
    expect(iconOf('sc-military')).toHaveClass('size-5');
    expect(iconOf('sc-tablets')).toHaveClass('size-5');
  });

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

  it('draws Science as its three symbols in the science green, their VP on the right', () => {
    renderPad();
    const science = screen.getByRole('group', { name: 'Science (Green)' });
    expect(within(science).queryByText('symbols')).toBeNull();
    for (const id of ['sc-tablets', 'sc-compasses', 'sc-gears']) {
      expect(labelOf(id).style.color).toBe('var(--color-science)');
      expect(labelOf(id).querySelector('svg')!.children.length).toBeGreaterThan(0);
    }
    type('sc-tablets', '2');
    const vp = within(science).getByText('4 VP');
    expect(vp.parentElement).toBe(document.getElementById('sc-science-vp'));
    expect(science.lastElementChild).toContainElement(vp);
  });

  it('clears the 0 placeholder while a box has focus', () => {
    renderPad();
    expect(document.getElementById('sc-military')).toHaveClass('focus:placeholder:opacity-0');
  });

  it('sends a rule’s page chip to the rulebook with the pad to come back to and the words to mark', () => {
    let seen: unknown;
    const Spy = () => {
      const location: Location<unknown> = useLocation();
      seen = location.state;
      return null;
    };
    mountPad(
      <CollectionFixture>
        <MemoryRouter initialEntries={['/score/7-wonders']}>
          <Routes>
            <Route path="/score/:slug" element={<SevenWondersPad />} />
            <Route path="/rules/:slug" element={<Spy />} />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
      { start: true },
    );
    showResults();
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    fireEvent.click(screen.getAllByRole('link', { name: 'Rulebook, p.6' })[0]!);
    expect(seen).toEqual({
      backTo: '/score/7-wonders',
      quote: expect.stringContaining('the player with the most coins in his or her treasury is the winner') as string,
    });
  });

  it('draws each row of the Results sheet with its category’s icon and colour', () => {
    renderPad();
    showResults();
    const rows = within(screen.getByRole('table')).getAllByRole('rowheader');
    const colours: Record<string, string> = {
      Military: '#d44',
      Treasury: '#c90',
      Wonder: '#a87b4f',
      Civilian: '#3b82f6',
      Science: 'var(--color-science)',
      Commercial: '#ca8a04',
      Guilds: '#8b5cf6',
    };
    const labelled = rows.filter((r) => colours[r.textContent!.trim()]);
    expect(labelled.map((r) => r.textContent!.trim())).toEqual(Object.keys(colours));
    for (const row of labelled) {
      const icon = row.querySelector('span.inline-flex') as HTMLElement;
      const colour = colours[row.textContent!.trim()]!;
      // jsdom resolves no var(), so a token is read as written.
      if (colour.startsWith('var(')) expect(icon.style.color).toBe(colour);
      else expect(icon).toHaveStyle({ color: colour });
      expect(icon.querySelector('svg')!.children.length).toBeGreaterThan(0);
    }
  });

  it("lists the rulebook's scoring, a line for each count, with its page", () => {
    renderPad();
    showResults();
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    for (const word of ['Military', 'Treasury', 'Wonder', 'Civilian', 'Science', 'Commercial', 'Guild']) {
      expect(rules).toHaveTextContent(word);
    }
    const card = JSON.parse(SCORE_PAD_CARDS.find((c) => c.gameId === '7-wonders')!.body) as ScoringJson;
    expect(within(rules).getAllByRole('listitem')).toHaveLength(card.rules.length);
  });

  it('says nothing of ties, and crowns nobody, before anyone has scored', () => {
    renderPad();
    showResults();
    expect(screen.getByRole('region', { name: 'Results' }).querySelectorAll('p')).toHaveLength(0);
    expect(screen.getByRole('table')).not.toHaveTextContent('1st');
  });

  it('crowns a winner as soon as one player has scored, though another has not', () => {
    renderPad();
    type('sc-military', '3');
    showResults();
    expect(screen.getByRole('table')).toHaveTextContent('1st');
    expect(screen.getByRole('table')).toHaveTextContent('2nd');
  });

  it('takes back a saved game whose every box is a number, and starts afresh from one that has a bad box', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ players: [blankPlayer(0, 'Ana', { gears: '2' }), blankPlayer(1, 'Bo')], active: 0 }),
    );
    const kept = renderPad();
    expect(screen.getByRole('button', { name: /^Ana / })).toBeInTheDocument();
    kept.unmount();

    localStorage.setItem(
      KEY,
      JSON.stringify({ players: [blankPlayer(0, 'Ana', { gears: 'x' }), blankPlayer(1, 'Bo')], active: 0 }),
    );
    renderPad(false);
    expect(screen.queryByDisplayValue('Ana')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Player 1');
  });
});
