import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import CampaignSheetPad from '../components/CampaignSheetPad';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { freshCampaign, recordFloor, type Campaign } from '../utils/campaignSheet';
import { CLASSES, RACES } from '../data/campaignSheet';

const ask = vi.hoisted(() => vi.fn());
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ ask, dialog: null }) }));

const GAME = 'dungeon-crawler-carl-unstoppable';
const KEY = `gameroom:score:${GAME}`;
const mount = () =>
  render(
    <MemoryRouter>
      <CampaignSheetPad game={GAME} />
    </MemoryRouter>,
  );
const put = (saved: Campaign) => localStorage.setItem(KEY, JSON.stringify(saved));
const saved = (): Campaign => JSON.parse(localStorage.getItem(KEY) ?? 'null') as Campaign;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sheet = (name: string) => within(screen.getByRole('dialog', { name }));
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed');
const clearFloors = (n: number, c = freshCampaign()) =>
  Array.from({ length: n }).reduce<Campaign>(
    (acc, _, i) => recordFloor(acc, i, { cleared: true, ticks: [], bosses: [] }),
    c,
  );
const withCrawlers = (c: Campaign, crawlers: Campaign['crawlers']): Campaign => ({ ...c, crawlers });
/** The number beside a stepper's Fewer button. */
const counted = (s: ReturnType<typeof sheet>, name: string) =>
  s.getByRole('button', { name: `Fewer ${name}, kept` }).parentElement!.textContent;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('the campaign sheet page', () => {
  it('mounts the campaign pad and names it from the pad when no game has answered', () => {
    render(
      <MemoryRouter initialEntries={[`/score/${GAME}`]}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Dungeon Crawler Carl: Unstoppable')).toBeInTheDocument();
    expect(screen.getByText('Floor 1 is next')).toBeInTheDocument();
  });
});

describe('the sheet buttons', () => {
  it('lets a chip be pressed and tapped, and a locked one be neither', () => {
    mount();
    click(/^Party/);
    const two = sheet('Party').getByRole('button', { name: '2 crawlers' });
    expect(two).not.toHaveAttribute('aria-disabled');
    expect(two).not.toHaveAttribute('tabindex');
    cleanup();
    put(recordFloor(freshCampaign(), 0, { cleared: true, ticks: [0, 1], bosses: [] }));
    mount();
    click(/^Benefits/);
    const locked = sheet('Benefits').getByRole('button', { name: 'Master a level 2 card, 8 XP' });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveAttribute('tabindex', '-1');
    fireEvent.click(locked);
    expect(saved().once[0]).toEqual([false, false, false]);
  });

  it('lets a row open its sheet, and a locked row stay shut', () => {
    mount();
    expect(screen.getByRole('button', { name: /^Party/ })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('button', { name: /^Benefits/ })).not.toHaveAttribute('aria-disabled');
    click(/^Carl/);
    expect(sheet('Carl').getByRole('button', { name: /^Race/ })).toHaveAttribute('aria-disabled', 'true');
    expect(sheet('Carl').getByRole('button', { name: /^Class/ })).toHaveAttribute('aria-disabled', 'true');
    cleanup();
    put(clearFloors(2));
    mount();
    click(/^Carl/);
    expect(sheet('Carl').getByRole('button', { name: /^Race/ })).not.toHaveAttribute('aria-disabled');
    expect(sheet('Carl').getByRole('button', { name: /^Class/ })).not.toHaveAttribute('aria-disabled');
  });
});

describe('the party sheet', () => {
  it('shows the chosen difficulty, party size and solo crawler as pressed', () => {
    put({ ...freshCampaign(), difficulty: 3, two: false, solo: 1 });
    mount();
    click(/^Party/);
    const party = sheet('Party');
    const states = (names: string[]) => names.map((n) => pressed(party.getByRole('button', { name: n })));
    expect(states(['Normal', 'Hard', 'Expert', 'Unbeatable'])).toEqual(['false', 'false', 'false', 'true']);
    expect(states(['1 crawler', '2 crawlers'])).toEqual(['true', 'false']);
    expect(states(['Carl', 'Princess Donut'])).toEqual(['false', 'true']);
  });

  it('moves between one crawler and two, and back', () => {
    mount();
    click(/^Party/);
    const party = sheet('Party');
    expect(pressed(party.getByRole('button', { name: '2 crawlers' }))).toBe('true');
    expect(pressed(party.getByRole('button', { name: '1 crawler' }))).toBe('false');
    fireEvent.click(party.getByRole('button', { name: '1 crawler' }));
    expect(saved().two).toBe(false);
    expect(pressed(party.getByRole('button', { name: '1 crawler' }))).toBe('true');
    fireEvent.click(party.getByRole('button', { name: '2 crawlers' }));
    expect(saved().two).toBe(true);
    expect(pressed(party.getByRole('button', { name: '2 crawlers' }))).toBe('true');
    expect(pressed(party.getByRole('button', { name: '1 crawler' }))).toBe('false');
  });

  it('sets the difficulty pressed one at a time', () => {
    mount();
    click(/^Party/);
    const party = sheet('Party');
    fireEvent.click(party.getByRole('button', { name: 'Unbeatable' }));
    expect(saved().difficulty).toBe(3);
    expect(pressed(party.getByRole('button', { name: 'Unbeatable' }))).toBe('true');
    expect(pressed(party.getByRole('button', { name: 'Hard' }))).toBe('false');
  });

  it('sets the solo crawler pressed one at a time', () => {
    put({ ...freshCampaign(), two: false });
    mount();
    click(/^Party/);
    const party = sheet('Party');
    expect(pressed(party.getByRole('button', { name: 'Carl' }))).toBe('true');
    fireEvent.click(party.getByRole('button', { name: 'Princess Donut' }));
    expect(pressed(party.getByRole('button', { name: 'Princess Donut' }))).toBe('true');
    expect(pressed(party.getByRole('button', { name: 'Carl' }))).toBe('false');
  });

  it('shows the party name trimmed in the header and its row, and "Name it" for a blank one', () => {
    mount();
    const where = () => screen.getByRole('region', { name: 'Where you are' }).firstElementChild!.textContent;
    expect(screen.getByRole('button', { name: /^Party/ }).textContent).toBe('PartyName it');
    click(/^Party/);
    fireEvent.change(sheet('Party').getByLabelText('Party name'), { target: { value: '   ' } });
    expect(where()).toBe('Hard · 2 crawlers');
    expect(screen.getByRole('button', { name: /^Party/ }).textContent).toBe('PartyName it');
    fireEvent.change(sheet('Party').getByLabelText('Party name'), { target: { value: '  Donut  ' } });
    expect(where()).toBe('Donut · Hard · 2 crawlers');
    expect(screen.getByRole('button', { name: /^Party/ }).textContent).toBe('PartyDonut');
  });
});

describe('the floor tiles', () => {
  it('outlines the next floor only', () => {
    put(clearFloors(1));
    mount();
    const done = screen.getByRole('button', { name: /^Floor 1/ });
    const next = screen.getByRole('button', { name: /^Floor 2/ });
    expect(next).toHaveClass('border-blue');
    expect(next).not.toHaveClass('border-border');
    expect(done).toHaveClass('border-border');
    expect(done).not.toHaveClass('border-blue');
  });

  it('outlines no floor once the campaign is complete', () => {
    put(clearFloors(3));
    mount();
    for (const n of [1, 2, 3]) {
      expect(screen.getByRole('button', { name: (label) => label.startsWith(`Floor ${n}`) })).not.toHaveClass(
        'border-blue',
      );
    }
  });

  it('counts defeats in the singular and the plural', () => {
    const c = freshCampaign();
    c.floors[0].defeats = 1;
    put(c);
    mount();
    expect(screen.getByText('1 defeat')).toBeInTheDocument();
    cleanup();
    c.floors[0].defeats = 2;
    put(c);
    mount();
    expect(screen.getByText('2 defeats')).toBeInTheDocument();
  });
});

describe('the crawler rows', () => {
  const row = (name: RegExp) => screen.getByRole('button', { name });
  const open = (crawlers: Campaign['crawlers']) => {
    put(withCrawlers(clearFloors(2), crawlers));
    mount();
  };

  it('shows the starting stats with their icons until Floor 2 is cleared', () => {
    mount();
    expect(within(row(/^Carl/)).getByAltText('health')).toBeInTheDocument();
    expect(within(row(/^Carl/)).getByAltText('mana')).toBeInTheDocument();
    expect(within(row(/^Carl/)).getByAltText('gold')).toBeInTheDocument();
  });

  it('asks for a race and class when neither is chosen', () => {
    open([
      { race: -1, cls: -1 },
      { race: -1, cls: -1 },
    ]);
    expect(row(/^Carl/)).toHaveTextContent('Choose race and class');
  });

  it('shows a race alone, the first one included', () => {
    open([
      { race: 0, cls: -1 },
      { race: 3, cls: -1 },
    ]);
    expect(row(/^Carl/).lastElementChild!.textContent).toBe(RACES[0].name);
    expect(row(/^Princess Donut/).lastElementChild!.textContent).toBe(RACES[3].name);
  });

  it('shows a class alone, the first one included', () => {
    open([
      { race: -1, cls: 0 },
      { race: -1, cls: 4 },
    ]);
    expect(row(/^Carl/).lastElementChild!.textContent).toBe(CLASSES[0].name);
    expect(row(/^Princess Donut/).lastElementChild!.textContent).toBe(CLASSES[4].name);
  });

  it('shows race and class together, the first of each included', () => {
    open([
      { race: 0, cls: 0 },
      { race: 2, cls: 5 },
    ]);
    expect(row(/^Carl/).lastElementChild!.textContent).toBe(`${RACES[0].name} ${CLASSES[0].name}`);
    expect(row(/^Princess Donut/).lastElementChild!.textContent).toBe(`${RACES[2].name} ${CLASSES[5].name}`);
  });
});

describe('a crawler sheet', () => {
  it('lists the starting health, mana and gold with their icons, and the race card’s once chosen', () => {
    mount();
    click(/^Carl/);
    const carl = sheet('Carl');
    const value = (label: string) => carl.getByText(label).nextElementSibling!.textContent;
    expect([value('Starting health'), value('Starting mana'), value('Starting gold')]).toEqual(['10', '2', '3']);
    expect(carl.getByAltText('health')).toBeInTheDocument();
    expect(carl.getByAltText('mana')).toBeInTheDocument();
    expect(carl.getByAltText('gold')).toBeInTheDocument();
    click('Done');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    cleanup();
    put(
      withCrawlers(clearFloors(2), [
        { race: 0, cls: -1 },
        { race: -1, cls: -1 },
      ]),
    );
    mount();
    click(/^Carl/);
    const cat = sheet('Carl');
    expect([
      cat.getByText('Starting health').nextElementSibling!.textContent,
      cat.getByText('Starting mana').nextElementSibling!.textContent,
      cat.getByText('Starting gold').nextElementSibling!.textContent,
    ]).toEqual(['4', '5', '5']);
  });

  it('shows the race and class chosen, the first of each included, and "Choose" for none', () => {
    put(
      withCrawlers(clearFloors(2), [
        { race: -1, cls: -1 },
        { race: 0, cls: 0 },
      ]),
    );
    mount();
    click(/^Carl/);
    expect(sheet('Carl').getByRole('button', { name: /^Race/ }).lastElementChild!.textContent).toBe('Choose');
    expect(sheet('Carl').getByRole('button', { name: /^Class/ }).lastElementChild!.textContent).toBe('Choose');
    click('Done');
    click(/^Princess Donut/);
    const donut = sheet('Princess Donut');
    expect(donut.getByRole('button', { name: /^Race/ }).lastElementChild!.textContent).toBe(RACES[0].name);
    expect(donut.getByRole('button', { name: /^Class/ }).lastElementChild!.textContent).toBe(CLASSES[0].name);
  });

  it('says what holds race and class back before Floor 2, in the rows too', () => {
    mount();
    click(/^Carl/);
    const carl = sheet('Carl');
    expect(carl.getByRole('button', { name: /^Race/ }).lastElementChild!.textContent).toBe('After Floor 2');
    expect(carl.getByRole('button', { name: /^Class/ }).lastElementChild!.textContent).toBe('After Floor 2');
  });
});

describe('the race and class sheets', () => {
  it('shows the stat icons once at the top and each race’s numbers on its row', () => {
    put(clearFloors(2));
    mount();
    click(/^Carl/);
    click(/^Race/);
    const race = sheet('Race');
    expect(race.getAllByAltText('health')).toHaveLength(1);
    expect(race.getAllByAltText('mana')).toHaveLength(1);
    expect(race.getAllByAltText('gold')).toHaveLength(1);
    const cat = race.getByRole('button', { name: /^Cat: 4 health, 5 mana, 5 gold/ });
    expect(
      within(cat)
        .getAllByText(/^\d+$/)
        .map((n) => n.textContent),
    ).toEqual(['4', '5', '5']);
    const elf = race.getByRole('button', { name: /^Elf: 6 health, 5 mana, 2 gold/ });
    expect(
      within(elf)
        .getAllByText(/^\d+$/)
        .map((n) => n.textContent),
    ).toEqual(['6', '5', '2']);
  });

  it('presses only the race chosen, and a class likewise, and closing returns to the crawler', () => {
    put(
      withCrawlers(clearFloors(2), [
        { race: 4, cls: 6 },
        { race: -1, cls: -1 },
      ]),
    );
    mount();
    click(/^Carl/);
    click(/^Race/);
    const race = sheet('Race');
    const raceStates = RACES.map((r) =>
      pressed(race.getByRole('button', { name: (label) => label.startsWith(`${r.name}:`) })),
    );
    expect(raceStates).toEqual(RACES.map((_, i) => String(i === 4)));
    fireEvent.click(race.getByRole('button', { name: /^Cat:/ }));
    expect(pressed(race.getByRole('button', { name: /^Cat:/ }))).toBe('true');
    expect(pressed(race.getByRole('button', { name: /^Human:/ }))).toBe('false');
    click('Done');
    expect(screen.getByRole('dialog', { name: 'Carl' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Race' })).not.toBeInTheDocument();
    click(/^Class/);
    const cls = sheet('Class');
    const clsStates = CLASSES.map((c) =>
      pressed(cls.getByRole('button', { name: (label) => label.startsWith(`${c.name}:`) })),
    );
    expect(clsStates).toEqual(CLASSES.map((_, i) => String(i === 6)));
    click('Close Class');
    expect(screen.getByRole('dialog', { name: 'Carl' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Class' })).not.toBeInTheDocument();
  });

  it('changes only the crawler it was opened for', () => {
    put(clearFloors(2));
    mount();
    click(/^Princess Donut/);
    click(/^Race/);
    fireEvent.click(sheet('Race').getByRole('button', { name: /^Elf:/ }));
    click('Done');
    click(/^Class/);
    fireEvent.click(sheet('Class').getByRole('button', { name: /^Legatus:/ }));
    expect(saved().crawlers).toEqual([
      { race: -1, cls: -1 },
      { race: 2, cls: 5 },
    ]);
  });
});

describe('the benefits sheet', () => {
  const rich = (c: Campaign = freshCampaign(), ticks = [0, 1, 2, 3, 4, 5]) => {
    put(recordFloor(c, 0, { cleared: true, ticks, bosses: [] }));
    mount();
    click(/^Benefits/);
    return sheet('Benefits');
  };

  it('has a Done button that closes it', () => {
    rich();
    click('Done');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('presses the crawler whose benefits it shows', () => {
    const benefits = rich();
    expect(pressed(benefits.getByRole('button', { name: 'Carl' }))).toBe('true');
    expect(pressed(benefits.getByRole('button', { name: 'Princess Donut' }))).toBe('false');
    fireEvent.click(benefits.getByRole('button', { name: 'Princess Donut' }));
    expect(pressed(benefits.getByRole('button', { name: 'Carl' }))).toBe('false');
    expect(pressed(benefits.getByRole('button', { name: 'Princess Donut' }))).toBe('true');
  });

  it('locks a benefit that costs more than the XP left, but not one that costs exactly that', () => {
    const benefits = rich(freshCampaign(), [0, 1, 2, 3, 4]);
    expect(benefits.getByText('Spendable XP').nextSibling).toHaveTextContent('5');
    expect(benefits.getByRole('button', { name: 'Remove a starting card, 5 XP' })).not.toHaveAttribute('aria-disabled');
    expect(benefits.getByRole('button', { name: 'Master a level 1 card, 4 XP' })).not.toHaveAttribute('aria-disabled');
    expect(benefits.getByRole('button', { name: 'Master a level 2 card, 8 XP' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    fireEvent.click(benefits.getByRole('button', { name: 'Remove a starting card, 5 XP' }));
    expect(benefits.getByText('Spendable XP').nextSibling).toHaveTextContent('0');
    const bought = benefits.getByRole('button', { name: 'Remove a starting card, 5 XP' });
    expect(bought).not.toHaveAttribute('aria-disabled');
    expect(pressed(bought)).toBe('true');
    expect(benefits.getByRole('button', { name: 'Master a level 1 card, 4 XP' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  describe('the upgrades kept', () => {
    const upgrades = [
      { who: 0, benefit: 0, gold: 1 },
      { who: 1, benefit: 0, gold: 2 },
      { who: 0, benefit: 0, gold: 3 },
      { who: 0, benefit: 1, gold: 4 },
      { who: 1, benefit: 1, gold: 5 },
      { who: 1, benefit: 1, gold: 6 },
    ];
    const first = 'Upgrade on a Strike, Rest or New Achievement!';
    const second = 'Upgrade on a character or mastered card';

    it('counts each crawler’s own upgrades of each benefit', () => {
      const benefits = rich({ ...freshCampaign(), upgrades });
      expect([counted(benefits, first), counted(benefits, second)]).toEqual(['2', '1']);
      fireEvent.click(benefits.getByRole('button', { name: 'Princess Donut' }));
      expect([counted(benefits, first), counted(benefits, second)]).toEqual(['1', '2']);
    });

    it('can undo only when something is kept', () => {
      const benefits = rich({ ...freshCampaign(), upgrades: [{ who: 0, benefit: 0, gold: 1 }] });
      expect(benefits.getByRole('button', { name: `Fewer ${first}, kept` })).toBeEnabled();
      expect(benefits.getByRole('button', { name: `Fewer ${second}, kept` })).toBeDisabled();
    });

    it('undoes the last upgrade of that crawler and benefit, and no other', () => {
      const benefits = rich({ ...freshCampaign(), upgrades });
      fireEvent.click(benefits.getByRole('button', { name: `Fewer ${first}, kept` }));
      expect(saved().upgrades).toEqual([upgrades[0], upgrades[1], upgrades[3], upgrades[4], upgrades[5]]);
      fireEvent.click(benefits.getByRole('button', { name: 'Princess Donut' }));
      fireEvent.click(benefits.getByRole('button', { name: `Fewer ${second}, kept` }));
      expect(saved().upgrades).toEqual([upgrades[0], upgrades[1], upgrades[3], upgrades[4]]);
    });
  });

  describe('the gold cost', () => {
    const ask = () => {
      const benefits = rich();
      fireEvent.click(benefits.getByRole('button', { name: '+ gold + 3 XP' }));
      return sheet('Upgrade’s gold cost');
    };

    it('starts at 2 gold, keeps the Benefits sheet under it, and goes back to it when closed', () => {
      const asking = ask();
      expect(asking.getByRole('button', { name: 'Keep it for 5 XP' })).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Benefits' })).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Upgrade’s gold cost' })).toBeInTheDocument();
      click('Close Upgrade’s gold cost');
      expect(screen.queryByRole('dialog', { name: 'Upgrade’s gold cost' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Benefits' })).toBeInTheDocument();
      expect(saved().upgrades).toEqual([]);
    });

    it('adds the upgrade and goes back to Benefits', () => {
      ask();
      click('Keep it for 5 XP');
      expect(saved().upgrades).toEqual([{ who: 0, benefit: 1, gold: 2 }]);
      expect(screen.queryByRole('dialog', { name: 'Upgrade’s gold cost' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Benefits' })).toBeInTheDocument();
    });

    it('steps down to 0 gold and no lower', () => {
      const asking = ask();
      fireEvent.click(asking.getByRole('button', { name: 'Fewer gold cost' }));
      expect(asking.getByRole('button', { name: 'Keep it for 4 XP' })).toBeInTheDocument();
      fireEvent.click(asking.getByRole('button', { name: 'Fewer gold cost' }));
      fireEvent.click(asking.getByRole('button', { name: 'Fewer gold cost' }));
      expect(asking.getByRole('button', { name: 'Keep it for 3 XP' })).toBeInTheDocument();
      expect(asking.getByRole('button', { name: 'Fewer gold cost' })).toBeDisabled();
      expect(asking.getByRole('button', { name: 'More gold cost' })).toBeEnabled();
    });

    it('steps up to 9 gold and no higher', () => {
      const asking = ask();
      for (let i = 0; i < 7; i++) fireEvent.click(asking.getByRole('button', { name: 'More gold cost' }));
      expect(asking.getByRole('button', { name: 'Keep it for 12 XP' })).toBeInTheDocument();
      expect(asking.getByRole('button', { name: 'More gold cost' })).toBeDisabled();
      expect(asking.getByRole('button', { name: 'Fewer gold cost' })).toBeEnabled();
    });
  });

  it('adds an upgrade for the crawler shown, and a solo party’s own crawler', () => {
    const benefits = rich();
    fireEvent.click(benefits.getByRole('button', { name: 'Princess Donut' }));
    fireEvent.click(benefits.getByRole('button', { name: '+ gold + 1 XP' }));
    click('Keep it for 3 XP');
    expect(saved().upgrades).toEqual([{ who: 1, benefit: 0, gold: 2 }]);
    cleanup();
    localStorage.clear();
    const solo = rich({ ...freshCampaign(), two: false, solo: 1 });
    expect(solo.queryByRole('group', { name: 'Crawler' })).not.toBeInTheDocument();
    fireEvent.click(solo.getByRole('button', { name: '+ gold + 1 XP' }));
    click('Keep it for 3 XP');
    expect(saved().upgrades).toEqual([{ who: 1, benefit: 0, gold: 2 }]);
  });
});

describe('a floor sheet', () => {
  const floor = (n: number) => screen.getByRole('button', { name: (label) => label.startsWith(`Floor ${n}`) });
  const open = (n: number) => {
    fireEvent.click(floor(n));
    return sheet(`Floor ${n}`);
  };
  const tick = (s: ReturnType<typeof sheet>, name: string) => fireEvent.click(s.getByRole('button', { name }));

  it('is titled for its floor, and offers no way to save before the question is answered', () => {
    put(clearFloors(1));
    mount();
    const second = open(2);
    expect(screen.getByRole('heading', { name: 'Floor 2' })).toBeInTheDocument();
    expect(second.queryByRole('button', { name: 'Save floor' })).not.toBeInTheDocument();
    expect(second.queryByRole('button', { name: /^Repeat Floor/ })).not.toBeInTheDocument();
    expect(second.queryByRole('button', { name: 'Edit this floor' })).not.toBeInTheDocument();
    expect(pressed(second.getByRole('button', { name: 'Yes' }))).toBe('false');
    expect(pressed(second.getByRole('button', { name: 'No' }))).toBe('false');
    expect(second.getByRole('button', { name: 'Yes' })).not.toHaveAttribute('aria-disabled');
    expect(second.getByRole('button', { name: 'No' })).not.toHaveAttribute('aria-disabled');
    expect(second.queryByText('Floor score')).not.toBeInTheDocument();
  });

  it('presses the answer given, and the other once it is changed', () => {
    mount();
    const s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'Yes' }));
    expect([pressed(s.getByRole('button', { name: 'Yes' })), pressed(s.getByRole('button', { name: 'No' }))]).toEqual([
      'true',
      'false',
    ]);
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    expect([pressed(s.getByRole('button', { name: 'Yes' })), pressed(s.getByRole('button', { name: 'No' }))]).toEqual([
      'false',
      'true',
    ]);
  });

  it('shows no defeat line for a cleared floor with none, and closes when saved', () => {
    mount();
    const s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'Yes' }));
    tick(s, 'HI ZEV!, 1 XP');
    expect(s.getByText('Floor score')).toBeInTheDocument();
    expect(s.queryByText('This floor, net')).not.toBeInTheDocument();
    expect(s.queryByText(/defeat/)).not.toBeInTheDocument();
    fireEvent.click(s.getByRole('button', { name: 'Save floor' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('adds and removes a tick, keeping the others', () => {
    mount();
    const s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'Yes' }));
    for (const n of ['HI ZEV!, 1 XP', 'Slam Down a Potion, 1 XP', 'Focus! FOCUS!, 1 XP']) tick(s, n);
    tick(s, 'Slam Down a Potion, 1 XP');
    expect(pressed(s.getByRole('button', { name: 'Slam Down a Potion, 1 XP' }))).toBe('false');
    expect(pressed(s.getByRole('button', { name: 'HI ZEV!, 1 XP' }))).toBe('true');
    tick(s, 'Medusadon, 2 XP');
    tick(s, 'Juicer, 1 XP');
    tick(s, 'Medusadon, 2 XP');
    fireEvent.click(s.getByRole('button', { name: 'Save floor' }));
    expect(saved().floors[0]).toMatchObject({ done: true, ticks: [2, 4], bosses: [0] });
  });

  it('scores a floor first cleared and then called a defeat as a defeat, bosses dropped', () => {
    mount();
    const s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'Yes' }));
    tick(s, 'HI ZEV!, 1 XP');
    tick(s, 'Medusadon, 2 XP');
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    expect(s.getByText('Floor score').nextSibling).toHaveTextContent('+1');
    expect(s.getByText('This floor, net').nextSibling).toHaveTextContent('−2');
  });

  it('names the floor to repeat after a defeat, on the button and in the note', () => {
    put(clearFloors(1));
    mount();
    const s = open(2);
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    expect(s.getByText(/Repeat Floor 2 to try again\./)).toBeInTheDocument();
    expect(s.getByRole('button', { name: 'Repeat Floor 2' })).toBeInTheDocument();
    fireEvent.click(s.getByRole('button', { name: 'Repeat Floor 2' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saved().floors[1].defeats).toBe(1);
  });

  it('shows the net of a floor as nothing, and as a gain, with no minus sign', () => {
    mount();
    let s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    tick(s, 'HI ZEV!, 1 XP');
    tick(s, 'What Big Muscles You Have!, 2 XP');
    expect(s.getByText('This floor, net').nextSibling!.textContent).toBe('+0');
    click('Close Floor 1');
    cleanup();
    const c = clearFloors(1);
    c.floors[0].defeats = 1;
    c.floors[0].ticks = [0, 1, 2, 3, 4, 5];
    put(c);
    mount();
    s = open(1);
    expect(s.getByText('This floor, net').nextSibling!.textContent).toBe('+4');
  });

  it('charges each earlier defeat of a cleared floor 3 and counts them in the plural', () => {
    const c = clearFloors(1);
    c.floors[0].defeats = 2;
    c.floors[0].ticks = [2];
    put(c);
    mount();
    const s = open(1);
    expect(s.getByText('2 defeats').nextSibling!.textContent).toBe('−6');
    expect(s.getByText('This floor, net').nextSibling!.textContent).toBe('−5');
  });

  it('keeps a cleared floor’s answer locked, even while it is being edited', () => {
    const c = clearFloors(1);
    c.floors[0].ticks = [2];
    put(c);
    mount();
    const s = open(1);
    const expectLocked = () => {
      expect(s.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-disabled', 'true');
      expect(s.getByRole('button', { name: 'No' })).toHaveAttribute('aria-disabled', 'true');
      expect(pressed(s.getByRole('button', { name: 'Yes' }))).toBe('true');
      expect(pressed(s.getByRole('button', { name: 'No' }))).toBe('false');
    };
    expectLocked();
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    expectLocked();
    fireEvent.click(s.getByRole('button', { name: 'Edit this floor' }));
    expectLocked();
    fireEvent.click(s.getByRole('button', { name: 'No' }));
    expectLocked();
    expect(s.getByRole('button', { name: 'Save floor' })).toBeInTheDocument();
  });

  it('closes after an edited floor is saved', () => {
    put(clearFloors(1));
    mount();
    const s = open(1);
    fireEvent.click(s.getByRole('button', { name: 'Edit this floor' }));
    tick(s, 'HI ZEV!, 1 XP');
    fireEvent.click(s.getByRole('button', { name: 'Save floor' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saved().floors[0]).toMatchObject({ done: true, defeats: 0, ticks: [2] });
    expect(floor(1)).toHaveTextContent('1');
  });
});

describe('leaving a floor half recorded', () => {
  it('closes at once when untouched, and asks once an answer is given', () => {
    mount();
    const open = () => fireEvent.click(screen.getByRole('button', { name: (label) => label.startsWith('Floor 1') }));
    const close = () => click('Close Floor 1');
    ask.mockClear();
    open();
    close();
    expect(screen.queryByRole('dialog', { name: 'Floor 1' })).not.toBeInTheDocument();
    open();
    click('Yes');
    close();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Discard your edits?' }));
    expect(screen.getByRole('dialog', { name: 'Floor 1' })).toBeInTheDocument();
  });

  it('closes a cleared floor at once when nothing changed, and asks once an achievement did', () => {
    put(clearFloors(1));
    mount();
    const open = () => fireEvent.click(screen.getByRole('button', { name: (label) => label.startsWith('Floor 1') }));
    ask.mockClear();
    open();
    click('Close Floor 1');
    expect(screen.queryByRole('dialog', { name: 'Floor 1' })).not.toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    open();
    click('Edit this floor');
    click('HI ZEV!, 1 XP');
    click('Close Floor 1');
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Discard your edits?' }));
  });
});
