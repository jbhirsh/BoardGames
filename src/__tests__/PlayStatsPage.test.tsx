import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayStatsPage from '../components/PlayStatsPage';
import type { ShownPlay } from '../utils/playLog';
import { SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { ownerPage, playOf } from './helpers/ownerPage';
import { fakeLog } from './helpers/padLog';
import { buttonIn, press } from './helpers/buttons';

// The owner's play stats: what the log adds up to, and what it opens as it grows.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 3, 17, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const [J, S, P, T] = ['Jess', 'Sam', 'Priya', 'Theo'];
/** Fourteen plays, newest first: Azul five times, Catan three, two co-op games, and older ones. */
const PLAYS = [
  playOf('2027-04-17', 'azul', [J, S, P], [P]),
  playOf('2027-04-16', 'azul', [J, S], [J]),
  playOf('2027-04-15', 'pandemic', [J, S], []),
  playOf('2027-04-10', 'catan', [J, S, P], [S]),
  playOf('2027-04-03', 'azul', [J, P], [P]),
  playOf('2027-03-14', 'azul', [J, P], [P]),
  playOf('2027-03-13', 'catan', [J, S, P, T], [J]),
  playOf('2027-03-07', 'hogwarts-battle', [J, S], [J, S]),
  playOf('2027-02-14', 'pandemic', [J, S, P, T], [J, S, P, T]),
  playOf('2027-02-13', 'codenames', [J, S, P, T], [J, T]),
  playOf('2027-01-10', 'love-letter', [J, S], [S]),
  playOf('2026-12-31', 'azul', [J, S, P], [S]),
  playOf('2026-12-30', 'catan', [J, S, P], [P]),
  playOf('2026-12-20', 'risk', [T, J], [T]),
];

const stubPlays = (plays: ShownPlay[] = PLAYS) => stubGraphql({ Plays: () => ({ plays }) });
const region = (name: string) => screen.getByLabelText(name, { selector: 'section' });
const texts = (els: HTMLElement[]) => els.map((e) => e.textContent);
const art = (slug: string) => SHELF.find((g) => g.slug === slug)!.img;

describe('the play stats', () => {
  it('counts every play until another range is picked', async () => {
    stubPlays(PLAYS.slice(0, 5));
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^5 plays/);
    const ranges = within(screen.getByLabelText('Which plays to count', { selector: '[role="group"]' })).getAllByRole(
      'button',
    );
    expect(ranges.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['This month', 'false'],
      ['This year', 'false'],
      ['All', 'true'],
    ]);
    expect(ranges[2]).toHaveClass('bg-surface');
    expect(ranges[0]).not.toHaveClass('bg-surface');
  });

  it('sums up the whole log first', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByText('14 plays of 7 games since Dec 20, 2026. Only you see this.')).toBeInTheDocument();
    expect(screen.getByText('Play stats', { selector: 'h1' })).toBeInTheDocument();
    expect(document.title).toBe('Play stats · The Game Room');
    expect(screen.queryByText('Still in the box')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText('Plays so far', { selector: 'section' })).toBeNull();
    expect(screen.queryByLabelText('No plays', { selector: 'section' })).toBeNull();
  });

  it('stacks a box for each play of the four most played, and shows the one picked', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^14 plays/);
    const most = region('Most played');
    expect(within(most).getByRole('heading')).toHaveTextContent('Most played Azul');
    expect(within(most).getByText('Priya wins it most, 3 times. Last out today.')).toBeInTheDocument();
    const towers = within(most).getAllByRole('button');
    expect(texts(towers)).toEqual([
      '5 plays of Azul',
      '3 plays of Catan',
      '2 plays of Pandemic',
      '1 play of Hogwarts Battle',
    ]);
    expect(towers.map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
    // The cover, then a box a play, 13px high, dropping in from the bottom up.
    const tiers = [...towers[1].querySelectorAll<HTMLElement>('.animate-tier-drop')];
    expect(tiers).toHaveLength(3);
    // Under reduced motion they don't animate at all: a drop that has run can leave their edges drawn another way.
    expect(tiers.every((t) => t.classList.contains('motion-reduce:animate-none'))).toBe(true);
    expect(tiers.map((t) => [t.style.height, t.style.translate, t.style.animationDelay])).toEqual([
      ['13px', '3px', '0.09s'],
      ['13px', '-3px', '0.06s'],
      ['13px', '-1px', '0.03s'],
    ]);
    expect(tiers.map((t) => t.querySelector('img')!.style.objectPosition)).toEqual(['50% 16%', '50% 53%', '50% 90%']);
    const covers = towers.map((t) => t.querySelector('img')!.parentElement!);
    expect(covers.map((c) => c.className.includes('ring-white'))).toEqual([true, false, false, false]);
    expect(covers.map((c) => /(?:^| )(-?rotate-\S+)/.exec(c.className)![1])).toEqual([
      '-rotate-3',
      'rotate-[2.5deg]',
      '-rotate-2',
      'rotate-4',
    ]);
    expect(covers[1].querySelector('img')).toHaveAttribute('src', art('catan'));
    const name = (t: HTMLElement) => t.lastElementChild!.lastElementChild!;
    expect(name(towers[0])).toHaveClass('font-bold');
    expect(name(towers[1])).not.toHaveClass('font-bold');

    fireEvent.click(towers[3]);
    expect(within(most).getByRole('heading')).toHaveTextContent('Number 4 at our table Hogwarts Battle');
    expect(within(most).getByText('Last out Mar 7.')).toBeInTheDocument();
    expect(towers[3]).toHaveAttribute('aria-pressed', 'true');
    expect(towers[0]).toHaveAttribute('aria-pressed', 'false');
    expect(within(most).getAllByText('Hogwarts Battle')).toHaveLength(2);
    expect(most.querySelector('.text-right')).toHaveTextContent(/^1play$/);
    expect(most.querySelector<HTMLElement>('.bg-cover')!.style.backgroundImage).toBe(
      `url("${art('hogwarts-battle')}")`,
    );
  });

  it('lists every game played behind a button', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    const toggle = await screen.findByRole('button', { name: "See all 7 games we've played" });
    const list = region('Every game played');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(list).queryByRole('list')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('Hide the list');
    const rows = within(list).getAllByRole('listitem');
    expect(texts(rows)).toEqual([
      'Azul5 plays',
      'Catan3 plays',
      'Pandemic2 plays',
      'Hogwarts Battle1 play',
      'Codenames1 play',
      'Love Letter1 play',
      'Risk1 play',
    ]);
    expect(rows.slice(0, 2).map((r) => r.querySelector<HTMLElement>('.h-2')!.style.width)).toEqual(['100%', '60%']);
    fireEvent.click(toggle);
    expect(within(list).queryByRole('list')).toBeNull();
  });

  it('puts the winners on a podium, co-op games aside, with the picked one’s best game', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^14 plays/);
    const wins = region('Who wins');
    expect(within(wins).getByRole('heading')).toHaveTextContent('Priya wears the crown');
    expect(within(wins).getByText('Across 11 games, co-op aside')).toBeInTheDocument();
    const places = within(wins).getAllByRole('button');
    // Second, first, third, fourth. Names are friends': on the page, never in a label.
    expect(texts(places)).toEqual([
      '3 wins Sam of 8 games',
      '4 wins Priya of 8 games',
      '3 wins Jess of 11 games',
      '2 wins Theo of 3 games',
    ]);
    for (const place of places) expect(place).not.toHaveAttribute('aria-label');
    expect(places.map((p) => p.querySelector('.stroke-crown') !== null)).toEqual([false, true, false, false]);
    expect(places.map((p) => /\bh-\S+/.exec(p.querySelector('.animate-step-rise')!.className)![0])).toEqual([
      'h-22',
      'h-28',
      'h-22',
      'h-13.5',
    ]);
    // Each in the colour of when they first played: Theo, Jess, Sam, then Priya.
    const colours = places.map(
      (p) => /text-team-text-\d/.exec(p.querySelector('svg.block')!.getAttribute('class')!)![0],
    );
    expect(colours).toEqual(['text-team-text-3', 'text-team-text-4', 'text-team-text-2', 'text-team-text-1']);
    expect(wins.querySelector('svg:has(> svg)')).toMatchSnapshot();
    expect(within(wins).getByText('Priya wins most at Azul')).toBeInTheDocument();
    expect(within(wins).getByText('Won 3 of 4')).toBeInTheDocument();
    expect(within(wins).getByText('Priya')).toHaveClass('bg-text');
    expect(within(wins).getByText('Theo')).not.toHaveClass('bg-text');

    fireEvent.click(places[3]);
    expect(places.map((p) => p.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true']);
    expect(within(wins).getByText('Theo wins most at Codenames')).toBeInTheDocument();
    expect(within(wins).getByText('Won 1 of 1')).toBeInTheDocument();
  });

  it('keeps the co-op games apart, won and lost together', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^14 plays/);
    const team = region('Won together');
    expect(within(team).getByRole('heading')).toHaveTextContent('2 wins together');
    expect(
      within(team).getByText("Won 2 of 3. Co-op games count for all of us, so they're not on the podium"),
    ).toBeInTheDocument();
    expect(texts(within(team).getAllByRole('listitem'))).toEqual(['PandemicWon 1 of 2', 'Hogwarts Battle1 team win']);
    const crew = team.querySelector('svg')!;
    expect(crew).toHaveAttribute('viewBox', '0 0 166.5 64');
    expect([...crew.querySelectorAll('path')].map((p) => p.getAttribute('transform'))).toEqual([
      'translate(0 0)',
      'translate(33.5 0)',
      'translate(67 0)',
      'translate(100.5 0)',
    ]);
  });

  it('counts the picked game’s plays in the plural, and webs the games missing the table', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^14 plays/);
    expect(within(region('Most played')).getByText('plays')).toBeInTheDocument();
    const web = region('Not played lately').querySelector<HTMLElement>('span[aria-hidden="true"]')!;
    expect(web.getAttribute('style')).toMatch(/mask-image/);
  });

  it('shows what has been off the table longest, whatever is counted, and the way to the shelf', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    fireEvent.click(await screen.findByRole('button', { name: 'This month' }));
    const lately = region('Not played lately');
    expect(within(lately).getByText('Longest since the last play, whatever you pick above')).toBeInTheDocument();
    const rows = within(lately).getAllByRole('listitem');
    expect(texts(rows)).toEqual(['Risk16 weeks ago', 'Love Letter13 weeks ago', 'Codenames9 weeks ago']);
    expect(rows.map((r) => /(?:^| )(-?rotate-\S+)/.exec(r.firstElementChild!.className)![1])).toEqual([
      '-rotate-2',
      'rotate-[1.5deg]',
      '-rotate-1',
    ]);
    expect(rows[0].querySelector('img')).toHaveAttribute('src', art('risk'));
    expect(within(lately).getByRole('link', { name: 'See the dusty shelf' })).toHaveAttribute('href', '/shelf');
  });

  it('counts only this month or this year, starting afresh on each', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^14 plays/);
    press(region('Most played'), /Pandemic/);
    press(region('Who wins'), /Theo/);
    press(document, 'This month');
    expect(screen.getByText('5 plays of 3 games in April. Only you see this.')).toBeInTheDocument();
    expect(buttonIn(region('Most played'), /Azul/)).toHaveAttribute('aria-pressed', 'true');
    press(region('Most played'), /Pandemic/);
    expect(within(region('Most played')).getByText('play')).toBeInTheDocument();
    // Nobody but Priya has won twice this month, and Theo hasn't played.
    expect(within(region('Who wins')).getByRole('heading')).toHaveTextContent('Priya wears the crown');
    expect(within(region('Won together')).getByRole('heading')).toHaveTextContent('No team wins yet');
    expect(within(region('Won together')).getByText(/^Won 0 of 1\. Co-op games/)).toBeInTheDocument();
    press(document, 'This year');
    expect(screen.getByText('11 plays of 6 games in 2027. Only you see this.')).toBeInTheDocument();
  });

  it('sums up a log with no plays this year', async () => {
    stubPlays(PLAYS.filter((p) => p.playedOn < '2027'));
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByText(/^3 plays/)).toBeInTheDocument();
  });

  it('says so when this month has no plays, with a way to log one', async () => {
    stubPlays(PLAYS.slice(5).map((p) => ({ ...p, playedOn: p.playedOn.replace('2027', '2026') })));
    render(ownerPage(<PlayStatsPage />));
    fireEvent.click(await screen.findByRole('button', { name: 'This month' }));
    const none = region('No plays');
    expect(within(none).getByText('No plays this month yet')).toBeInTheDocument();
    expect(screen.getByText('0 plays of 0 games in April. Only you see this.')).toBeInTheDocument();
    for (const name of ['Most played', 'Who wins', 'Won together'])
      expect(screen.queryByLabelText(name, { selector: 'section' })).toBeNull();
    expect(region('Not played lately')).toBeInTheDocument();
    press(document, 'This year');
    expect(within(region('No plays')).getByText('No plays this year yet')).toBeInTheDocument();
    press(region('No plays'), 'Log a play');
    const picker = screen.getByLabelText('Log a play', { selector: '[role="dialog"]' });
    press(picker, 'Close Log a play');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a log of few people or games', () => {
  const many = (n: number, slug: string, who: string[], won: string[]) =>
    Array.from({ length: n }, () => playOf('2027-04-17', slug, who, won));

  it('has no podium when every play is co-op, and no co-op panel’s games when none is', async () => {
    stubPlays(many(10, 'pandemic', [J, S], [J, S]));
    const { unmount } = render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByRole('button', { name: 'See the game we played' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Who wins' })).toBeNull();
    expect(
      within(region('Won together')).getByText("Co-op games count for all of us, so they're not on the podium"),
    ).toBeInTheDocument();
    expect(within(region('Won together')).getByRole('heading')).toHaveTextContent('10 wins together');
    unmount();

    stubPlays(many(10, 'azul', [J, S], []));
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^10 plays of 1 game since today/);
    const wins = region('Who wins');
    expect(within(wins).getByRole('heading')).toHaveTextContent('No crown yet');
    expect(within(wins).getByText('Across 10 games')).toBeInTheDocument();
    expect(wins.querySelector('.stroke-crown')).toBeNull();
    expect(wins.querySelector('rect')).toBeNull();
    expect(within(wins).getByText("Jess's first win here is still to come")).toBeInTheDocument();
    expect(texts(within(wins).getAllByRole('button'))).toEqual(['0 wins Sam of 10 games', '0 wins Jess of 10 games']);
    const team = region('Won together');
    expect(within(team).getByRole('heading')).toHaveTextContent('No team wins yet');
    expect(within(team).getByText('A co-op win will show up here')).toBeInTheDocument();
    expect(within(team).queryByRole('list')).toBeNull();
  });

  it('counts one win as one', async () => {
    stubPlays([...many(9, 'azul', [J, S], []), playOf('2027-03-01', 'azul', [J, S], [J])]);
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^10 plays/);
    expect(texts(within(region('Who wins')).getAllByRole('button'))).toEqual([
      '0 wins Sam of 10 games',
      '1 win Jess of 10 games',
    ]);
    // Played today, so nothing is missing the table.
    const lately = region('Not played lately');
    expect(within(lately).getByText("Every game we've logged has been out in the last two weeks")).toBeInTheDocument();
    expect(within(lately).queryByRole('listitem')).toBeNull();
  });

  it('keeps to four people arm in arm and three co-op games, however many there are', async () => {
    const collection = SHELF.map((g) => (g.slug === 'azul' ? { ...g, group: 'coop' as const } : g));
    stubPlays([
      ...many(6, 'azul', [J, S, P, T, 'Ana'], [J, S, P, T, 'Ana']),
      ...['pandemic', 'mysterium', 'hogwarts-battle'].flatMap((slug) => many(1, slug, [J, S], [J, S])),
      playOf('2027-04-17', 'catan', [J, S, P, T, 'Ana'], [P]),
    ]);
    render(ownerPage(<PlayStatsPage />, { games: { collection } }));
    await screen.findByText(/^10 plays/);
    const team = region('Won together');
    expect(within(team).getAllByRole('listitem')).toHaveLength(3);
    const crew = [...team.querySelector('svg')!.querySelectorAll('path')];
    expect(crew.map((p) => /text-team-text-\d/.exec(p.getAttribute('class')!)![0])).toEqual(
      [1, 2, 3, 4].map((n) => `text-team-text-${n}`),
    );
    // Four stand on the podium.
    expect(within(region('Who wins')).getAllByRole('button')).toHaveLength(4);
  });

  it('gives third place the bronze step', async () => {
    stubPlays([
      ...many(5, 'azul', [J, S, P], [J]),
      ...many(4, 'azul', [J, S, P], [S]),
      ...many(1, 'azul', [J, S, P], [P]),
    ]);
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^10 plays/);
    const steps = within(region('Who wins')).getAllByRole('button');
    expect(texts(steps).map((t) => t![0])).toEqual(['4', '5', '1']);
    expect(steps[2].querySelector('.animate-step-rise')).toHaveClass('h-17.5');
  });

  it('says when the collection didn’t load, shows no figures, and asks again', async () => {
    stubPlays(many(5, 'azul', [J, S], [J]));
    const reload = vi.fn();
    render(ownerPage(<PlayStatsPage />, { games: { collection: [], collectionStatus: 'failed', reload } }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The collection didn't load. Check your connection and try again.",
    );
    await act(async () => {});
    expect(screen.queryByRole('region')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('names a game on its way once the games come', async () => {
    stubPlays(many(5, 'arkham-horror-remastered', [J, S], [J]));
    const { rerender } = render(
      ownerPage(<PlayStatsPage />, { games: { collectionStatus: 'loading', comingSoon: [] } }),
    );
    await act(async () => {});
    rerender(ownerPage(<PlayStatsPage />));
    expect(await screen.findByRole('button', { name: '5 plays of Arkham Horror: Remastered' })).toBeInTheDocument();
  });

  it('shows a bare matte for a game with no art, and a game on its way by name', async () => {
    stubPlays([...many(3, 'azul', [J, S], [J]), ...many(3, 'arkham-horror-remastered', [J, S], [J])]);
    render(ownerPage(<PlayStatsPage />, { games: { collection: SHELF.map((g) => ({ ...g, img: undefined })) } }));
    await screen.findByText(/^6 plays/);
    const most = region('Most played');
    expect(within(most).getByRole('button', { name: '3 plays of Arkham Horror: Remastered' })).toBeInTheDocument();
    expect(within(most).getByRole('button', { name: '3 plays of Azul' }).querySelector('img')).toBeNull();
    expect(within(most).getByRole('heading')).toHaveTextContent('Joint most played');
    expect(most.querySelector('span.absolute img')).toBeNull();
  });
});

describe('the first few plays', () => {
  const FIRST = [
    playOf('2027-04-16', 'love-letter', [J, T], [T]),
    playOf('2027-04-15', 'codenames', [J, S, P, T], [J, S]),
    playOf('2027-04-12', 'pandemic', [J, S, P, T], [J, S, P, T]),
    playOf('2027-04-10', 'azul', [J, P], [P]),
  ];

  it('shows each box and who won it, and what opens next', async () => {
    stubPlays(FIRST);
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByText('4 plays since Apr 10. Only you see this.')).toBeInTheDocument();
    const soFar = region('Plays so far');
    expect(within(soFar).getByRole('heading')).toHaveTextContent("Four plays in, and everyone's won one");
    expect(within(soFar).getByText("A lovely start. Here's every box you've opened so far.")).toBeInTheDocument();
    const boxes = [...soFar.querySelectorAll('.animate-tier-drop')];
    expect(boxes.every((b) => b.classList.contains('motion-reduce:animate-none'))).toBe(true);
    expect(boxes.map((b) => b.querySelector('img')!.getAttribute('src'))).toEqual(
      ['azul', 'pandemic', 'codenames', 'love-letter'].map(art),
    );
    expect(boxes.map((b) => /(?:^| )(-?rotate-\S+)/.exec(b.className)![1])).toEqual([
      '-rotate-9',
      'rotate-4',
      '-rotate-4',
      'rotate-10',
    ]);
    expect(soFar.querySelector('img')).toHaveAttribute('src', art('azul'));
    const rows = within(region('The first plays')).getAllByRole('listitem');
    expect(texts(rows)).toEqual([
      'AzulPriya wonApr 10',
      'PandemicWon togetherApr 12',
      'CodenamesJess and Sam wonApr 15',
      'Love LetterTheo wonApr 16',
    ]);
    expect(rows.map((r) => r.querySelectorAll('svg').length)).toEqual([1, 4, 2, 1]);
    expect(rows[0].querySelector('svg')).toHaveClass('text-team-text-2');
    expect(screen.queryByRole('group', { name: 'Which plays to count' })).toBeNull();
    for (const name of ['Who wins', 'Won together', 'Not played lately'])
      expect(screen.queryByRole('region', { name })).toBeNull();

    const waiting = ['Most played', "The winners' podium", 'The dusty shelf'].map(region);
    expect(texts(waiting)).toEqual([
      'Most playedA tower of boxes, one for each play1 more play to go',
      "The winners' podiumWho takes the crown, and at which game6 more plays to go",
      "The dusty shelfGames that haven't been out for a whileOpens May 10",
    ]);
    const pips = (el: HTMLElement) =>
      [...el.querySelectorAll('svg.size-4')].map((s) => /text-team-text-\d/.exec(s.getAttribute('class')!)?.[0] ?? '');
    expect(pips(waiting[0])).toEqual([1, 2, 3, 4].map((n) => `text-team-text-${n}`).concat(''));
    expect(pips(waiting[1])).toHaveLength(10);
    expect(pips(waiting[1]).filter((c) => c)).toHaveLength(4);
    expect(pips(waiting[2])).toEqual([]);
    expect(waiting.map((w) => w.querySelector('svg')!.outerHTML)).toMatchSnapshot();
  });

  it('draws no empty row of pips for the shelf, which counts days', async () => {
    stubPlays(FIRST);
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^4 plays/);
    expect(region('The dusty shelf').querySelector('.flex-wrap')).toBeNull();
    expect(region('Most played').querySelector('.flex-wrap')).not.toBeNull();
  });

  it('logs a play from there', async () => {
    stubPlays(FIRST);
    render(ownerPage(<PlayStatsPage />));
    fireEvent.click(await screen.findByRole('button', { name: 'Log a play' }));
    expect(screen.getByRole('dialog', { name: 'Log a play' })).toBeInTheDocument();
  });

  it('starts from nothing', async () => {
    stubPlays([]);
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByText('Only you see this.')).toBeInTheDocument();
    const soFar = region('Plays so far');
    expect(within(soFar).getByRole('heading')).toHaveTextContent('Your first play starts the count');
    expect(
      within(soFar).getByText('Log a game when the box goes back on the shelf, and see who wins here.'),
    ).toBeInTheDocument();
    expect(soFar.querySelector('img')).toBeNull();
    expect(soFar.querySelector('.border-b-3')).toBeNull();
    expect(screen.queryByRole('region', { name: 'The first plays' })).toBeNull();
    expect(region('Most played')).toHaveTextContent('5 more plays to go');
    expect(region('The dusty shelf')).toHaveTextContent('Opens a month after the first play');
  });

  it('opens most played at five plays, and keeps the rest in the box', async () => {
    stubPlays([playOf('2027-04-17', 'azul', [J, P], [P]), ...FIRST]);
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText('5 plays of 4 games since Apr 10. Only you see this.');
    expect(within(region('Most played')).getAllByRole('button')).toHaveLength(4);
    expect(region("The winners' podium")).toHaveTextContent('5 more plays to go');
    expect(region('The dusty shelf')).toBeInTheDocument();
    expect(screen.queryByText('A tower of boxes, one for each play')).toBeNull();
    expect(region('Won together')).toBeInTheDocument();
  });

  it('opens the dusty shelf by the calendar, however few the plays', async () => {
    stubPlays([playOf('2027-03-01', 'pandemic', [J], [])]);
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByText('Lost together')).toBeInTheDocument();
    expect(within(region('Not played lately')).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText("Games that haven't been out for a while")).toBeNull();
    expect(region('The first plays').querySelectorAll('li svg')).toHaveLength(0);
    expect(region("The winners' podium")).toBeInTheDocument();
  });

  it('keeps the shelf in the box while the podium is open', async () => {
    stubPlays(Array.from({ length: 10 }, () => playOf('2027-04-17', 'azul', [J, S, P, T, 'Ana'], [J])));
    const { unmount } = render(ownerPage(<PlayStatsPage />));
    await screen.findByText(/^10 plays/);
    expect(region('The dusty shelf')).toHaveTextContent('Opens May 17');
    expect(screen.queryByRole('region', { name: "The winners' podium" })).toBeNull();
    unmount();
    stubPlays([playOf('2027-04-17', 'pandemic', [J, S, P, T, 'Ana'], [J, S, P, T, 'Ana'])]);
    render(ownerPage(<PlayStatsPage />));
    await screen.findByText('Won together');
    expect(region('The first plays').querySelectorAll('li svg')).toHaveLength(4);
  });
});

describe('the page itself', () => {
  it('counts a play the phone hasn’t sent yet', async () => {
    stubPlays(PLAYS);
    const pending = [{ kind: 'log' as const, play: playOf('2027-04-17', 'uno', [J], [J]) }];
    render(ownerPage(<PlayStatsPage />, { log: { ...fakeLog(), pending, waiting: 1 } }));
    expect(await screen.findByText(/^15 plays of 8 games/)).toBeInTheDocument();
  });

  it('says why the plays didn’t come, and asks again at Try again', async () => {
    let fail = true;
    stubGraphql({
      Plays: () => (fail ? gqlError('The log is resting', 'INTERNAL_SERVER_ERROR', 500) : { plays: PLAYS }),
    });
    render(ownerPage(<PlayStatsPage />));
    expect(await screen.findByRole('alert')).toHaveTextContent('The log is resting');
    expect(screen.queryByText(/Only you see this/)).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^14 plays/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('waits for the games before counting', async () => {
    stubPlays();
    render(ownerPage(<PlayStatsPage />, { games: { collectionStatus: 'loading', collection: [], comingSoon: [] } }));
    await act(async () => {});
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/Only you see this/)).toBeNull();
  });

  it('is the not-found page for anyone but the owner, who asks for nothing', () => {
    const spy = stubPlays();
    render(ownerPage(<PlayStatsPage />, { admin: false }));
    expect(screen.getByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
    expect(operations(spy)).toEqual([]);
  });

  it('shows its header in grey while the session is asked', () => {
    stubPlays();
    const { container } = render(ownerPage(<PlayStatsPage />, { admin: false, loaded: false }));
    expect(container.querySelector('header')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.rules-box-art')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'This box is empty' })).toBeNull();
  });
});
