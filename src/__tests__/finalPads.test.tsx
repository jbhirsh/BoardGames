import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinalPad from '../components/FinalPad';
import type { FinalPadId } from '../data/scoreCalculators';
import { FINAL_PADS } from '../utils/finalPads';
import { CollectionFixture } from './helpers/GamesFixture';
import { showResults, startPad } from './helpers/startPad';

// The one pad's three described games: their icons, what a table's picks change, and tie notes.
// Their forms and sums are in SevenWondersPad.test.tsx, scorePads.test.tsx and the sums' own tests.

const DEAL = 'gameroom:score:dominion:deal';
const SCORING_CARDS = ['Gardens', 'Duke', 'Harem (Farm)', 'Mill', 'Nobles'];

function open(id: FinalPadId, address = `/score/${id}`) {
  const view = render(
    <CollectionFixture>
      <MemoryRouter initialEntries={[address]}>
        <FinalPad id={id} />
      </MemoryRouter>
    </CollectionFixture>,
  );
  startPad();
  return view;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const results = () => screen.getByRole('region', { name: 'Results' });
/** A box's drawn icon: its colour, and whether it draws anything. */
const boxIcon = (id: string) => {
  const svg = document.querySelector(`label[for="${id}"] svg`)!;
  return [(svg.parentElement as HTMLElement).style.color, svg.childElementCount > 0];
};
/** The pictures a Results row and a counting row draw. */
const rowPicture = (row: string) =>
  within(screen.getByRole('table')).getByRole('rowheader', { name: row }).querySelector('img')?.dataset.picture;
/** A counting row's picture; its row is not a label. */
const countPicture = (id: string) => document.querySelector<HTMLImageElement>(`#${id} img`)?.dataset.picture;
/** Three players saved, so a tie can be one of two others. */
const seats = (id: FinalPadId, scored: Record<string, unknown>) =>
  localStorage.setItem(
    `gameroom:score:${id}`,
    JSON.stringify({
      players: ['Ana', 'Ben', 'Cy'].map((name, i) => ({
        id: i,
        name,
        ...FINAL_PADS[id].blank(),
        ...(i === 0 && scored),
      })),
      active: 0,
      started: true,
    }),
  );

beforeEach(() => localStorage.clear());

describe('Ticket to Ride’s description', () => {
  const pictures = {
    Routes: 'route',
    'Tickets completed': 'ticket-made',
    'Tickets missed': 'ticket-missed',
    'European Express': 'longest-path',
    Stations: 'station',
  };

  it('draws a picture on each row of the form and the Results', () => {
    open('ticket-to-ride', '/score/ticket-to-ride?map=europe');
    // A route's row draws as many cars as it is long.
    const cars = (id: string) => document.querySelector<HTMLElement>(`#${id} [data-cars] > span`)!.style.width;
    expect(cars('sc-route-8')).toBe('96px');
    expect(cars('sc-route-1')).toBe('12px');
    // Longest path and each ticket's Made and Missed draw theirs in the form too.
    click('+ Add ticket');
    const drawn = [...document.querySelectorAll('img')].map((img) => img.dataset.picture);
    expect(drawn).toEqual(expect.arrayContaining(['ticket-made', 'ticket-missed', 'longest-path']));
    expect(countPicture('sc-stations')).toBe('station');
    showResults();
    for (const [row, picture] of Object.entries(pictures)) expect(rowPicture(row)).toBe(picture);
  });

  it('counts the stations kept, under a rule, on Europe alone', () => {
    open('ticket-to-ride', '/score/ticket-to-ride?map=europe');
    click('Fewer Stations kept');
    expect(document.getElementById('sc-stations-pts')).toHaveTextContent('= 8 points');
    expect(document.getElementById('sc-stations')!.closest('.border-t')).not.toBeNull();
    expect(document.getElementById('sc-route-1')!.closest('.border-t')).toBeNull();
  });

  it('lists each map’s route lengths, shortest first', () => {
    open('ticket-to-ride', '/score/ticket-to-ride?map=europe');
    const ids = () => [...document.querySelectorAll('.sc-row[id^="sc-route-"]')].map((el) => el.id.slice(9));
    expect(ids()).toEqual(['1', '2', '3', '4', '6', '8']);
  });

  it('keeps the longest path ticked through a reload', () => {
    const view = open('ticket-to-ride');
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Continuous Path/ }));
    view.unmount();
    open('ticket-to-ride');
    expect(screen.getByRole('checkbox', { name: /Longest Continuous Path/ })).toBeChecked();
  });

  it('starts afresh from a saved ticket that is no ticket', () => {
    seats('ticket-to-ride', { tickets: [null] });
    open('ticket-to-ride');
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('says nothing of ties before anyone scores', () => {
    open('ticket-to-ride');
    showResults();
    expect(results().querySelectorAll('p')).toHaveLength(0);
  });

  it('notes a tie between players who have not scored once another has', () => {
    seats('ticket-to-ride', { longest: true });
    open('ticket-to-ride');
    showResults();
    expect(results()).toHaveTextContent('Ben and Cy tie on');
  });

  it('reads the US rulebook on the US map', () => {
    open('ticket-to-ride');
    click('Scoring Rules');
    const links = within(screen.getByRole('region', { name: 'Scoring rules' })).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href')).filter((h) => h!.includes('europe'))).toEqual([]);
  });
});

describe('Dominion’s description', () => {
  const pictures = {
    Estates: 'estate',
    Duchies: 'duchy',
    Provinces: 'province',
    Curses: 'curse',
    Gardens: 'gardens',
    Duke: 'duke',
    'Harem (Farm)': 'harem',
    Mill: 'mill',
    Nobles: 'nobles',
  };

  it('draws a picture on each card’s row, in the form and the Results', () => {
    localStorage.setItem(DEAL, JSON.stringify(SCORING_CARDS));
    open('dominion');
    expect(countPicture('sc-estates')).toBe('estate');
    expect(countPicture('sc-duke')).toBe('duke');
    expect(boxIcon('sc-deck')).toEqual(['var(--color-text3)', true]);
    // The VP cards and the crow have a version for a dark page.
    expect(document.querySelector('#sc-estates source')).toHaveAttribute('media', '(prefers-color-scheme: dark)');
    expect(document.querySelector('#sc-duke source')).toBeNull();
    showResults();
    for (const [row, picture] of Object.entries(pictures)) expect(rowPicture(row)).toBe(picture);
  });

  it('says nothing of ties before anyone scores', () => {
    open('dominion');
    showResults();
    expect(results().querySelectorAll('p')).toHaveLength(0);
  });

  it('notes a tie between players who have not scored once another has', () => {
    seats('dominion', { estates: '1' });
    open('dominion');
    showResults();
    expect(results()).toHaveTextContent('Ben and Cy tie on');
  });
});

describe('7 Wonders’ description', () => {
  it('notes a tie between players who have not scored once another has', () => {
    seats('7-wonders', { civilian: '3' });
    open('7-wonders');
    showResults();
    expect(results()).toHaveTextContent('Ben and Cy tie on');
  });

  it('leaves Dominion’s picked cards alone on New game', () => {
    localStorage.setItem(DEAL, JSON.stringify(['Gardens']));
    open('7-wonders');
    click('New game');
    expect(JSON.parse(localStorage.getItem(DEAL)!)).toEqual(['Gardens']);
  });
});
