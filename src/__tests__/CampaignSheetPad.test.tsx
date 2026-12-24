import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CampaignSheetPad from '../components/CampaignSheetPad';
import { CollectionFixture } from './helpers/GamesFixture';
import { freshCampaign, recordFloor, type Campaign } from '../utils/campaignSheet';

const ask = vi.hoisted(() => vi.fn());
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ ask, dialog: null }) }));

const GAME = 'dungeon-crawler-carl-unstoppable';
const KEY = `gameroom:score:${GAME}`;
const mount = () =>
  render(
    <CollectionFixture>
      <MemoryRouter>
        <CampaignSheetPad game={GAME} />
      </MemoryRouter>
    </CollectionFixture>,
  );
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const put = (saved: unknown) => localStorage.setItem(KEY, JSON.stringify(saved));
const saved = (): Campaign => JSON.parse(localStorage.getItem(KEY) ?? 'null') as Campaign;
const clearFloors = (n: number, c = freshCampaign()) =>
  Array.from({ length: n }).reduce<Campaign>(
    (acc, _, i) => recordFloor(acc, i, { cleared: true, ticks: [], bosses: [] }),
    c,
  );
const dialog = () => screen.getByRole('dialog');
const inDialog = () => within(dialog());

beforeEach(() => {
  localStorage.clear();
  ask.mockReset();
});
afterEach(cleanup);

describe('the campaign sheet', () => {
  it('starts on Floor 1 with the starting stats and a tile for the next floor only', () => {
    mount();
    expect(screen.getByText('Floor 1 is next')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Floor 1\s*Record/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Floor 2/ })).not.toBeInTheDocument();
    expect(screen.getByText('Hard · 2 crawlers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Carl/ })).toHaveTextContent(/10.*2.*3/);
  });

  it('keeps Scoring Rules and Win or lose as two closed cards', () => {
    mount();
    // A line with an ending is in Win or lose, every other in Scoring Rules.
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    expect(rules).not.toHaveTextContent('All players successfully go down the stairs.');
    expect(rules).toHaveTextContent('Each floor has its own method for going down the stairs');
    const win = screen.getByRole('region', { name: 'Win or lose' });
    fireEvent.click(within(win).getByRole('button', { name: 'Win or lose' }));
    expect(within(win).getByText('All players successfully go down the stairs.')).toBeVisible();
    expect(within(win).getAllByRole('link', { name: 'Rulebook, p.2' })).toHaveLength(2);
    expect(win).not.toHaveTextContent('Each floor has its own method');
  });

  it('names the party and sets the difficulty and the crawlers in one sheet, and keeps them', () => {
    mount();
    click(/^Party/);
    fireEvent.change(inDialog().getByLabelText('Party name'), { target: { value: 'Donut & Carl' } });
    fireEvent.click(inDialog().getByRole('button', { name: 'Expert' }));
    fireEvent.click(inDialog().getByRole('button', { name: '1 crawler' }));
    fireEvent.click(inDialog().getByRole('button', { name: 'Princess Donut' }));
    expect(saved()).toMatchObject({ name: 'Donut & Carl', difficulty: 2, two: false, solo: 1 });
    click('Done');
    expect(screen.getByText('Donut & Carl · Expert · 1 crawler')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Carl/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Princess Donut/ })).toBeInTheDocument();
  });

  describe('a crawler', () => {
    it('shows its starting stats and cards, with race and class held back until Floor 2', () => {
      mount();
      click(/^Carl/);
      expect(inDialog().getByText('Smush')).toBeInTheDocument();
      expect(inDialog().getByText('Race and class come with the Floor 2 reward.')).toBeInTheDocument();
      expect(inDialog().getByRole('button', { name: /^Race/ })).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(inDialog().getByRole('button', { name: /^Race/ }));
      expect(screen.queryByRole('dialog', { name: 'Race' })).not.toBeInTheDocument();
    });

    it('takes its starting stats from the race chosen once Floor 2 is cleared', () => {
      put(clearFloors(2));
      mount();
      expect(screen.getByRole('button', { name: /^Carl/ })).toHaveTextContent('Choose race and class');
      click(/^Carl/);
      expect(inDialog().getByText('Set by your race card. 10, 2 and 3 until you choose one.')).toBeInTheDocument();
      click(/^Race/);
      fireEvent.click(inDialog().getByRole('button', { name: /^Cat: 4 health, 5 mana, 5 gold/ }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Done' }));
      expect(inDialog().getByText('Set by the Cat card.')).toBeInTheDocument();
      click(/^Class/);
      fireEvent.click(inDialog().getByRole('button', { name: /^Legatus/ }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Done' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Done' }));
      expect(screen.getByRole('button', { name: /^Carl/ })).toHaveTextContent('Cat Legatus');
      expect(saved().crawlers[0]).toEqual({ race: 0, cls: 5 });
    });
  });

  describe('a floor', () => {
    it('asks whether it was cleared, then scores what was ticked and opens the next floor', () => {
      mount();
      click(/Floor 1\s*Record/);
      expect(inDialog().queryByRole('button', { name: /HI ZEV/ })).not.toBeInTheDocument();
      fireEvent.click(inDialog().getByRole('button', { name: 'Yes' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'HI ZEV!, 1 XP' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'What Big Muscles You Have!, 2 XP' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Medusadon, 2 XP' }));
      expect(inDialog().getByText('+5')).toBeInTheDocument();
      fireEvent.click(inDialog().getByRole('button', { name: 'Save floor' }));
      expect(screen.getByText('Floor 2 is next')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Floor 1\s*5/ })).toBeInTheDocument();
      expect(screen.getByText('Score so far').nextSibling).toHaveTextContent('5');
      expect(saved().floors[0]).toEqual({ done: true, defeats: 0, ticks: [2, 5], bosses: [5] });
    });

    it('takes a defeat as 3 off, shows what it costs, and keeps the achievements but not the bosses', () => {
      mount();
      click(/Floor 1\s*Record/);
      fireEvent.click(inDialog().getByRole('button', { name: 'No' }));
      expect(inDialog().getByText(/this costs 3 points/)).toBeInTheDocument();
      expect(inDialog().queryByRole('button', { name: /Medusadon/ })).not.toBeInTheDocument();
      fireEvent.click(inDialog().getByRole('button', { name: 'HI ZEV!, 1 XP' }));
      expect(inDialog().getByText('1 defeat').nextSibling).toHaveTextContent('−3');
      expect(inDialog().getByText('This floor, net').nextSibling).toHaveTextContent('−2');
      fireEvent.click(inDialog().getByRole('button', { name: 'Repeat Floor 1' }));
      expect(screen.getByText('Floor 1 is next')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Floor 1\s*Record\s*1 defeat/ })).toBeInTheDocument();
      expect(saved().floors[0]).toEqual({ done: false, defeats: 1, ticks: [2], bosses: [] });
      expect(screen.getByText('Score so far').nextSibling).toHaveTextContent('−2');
    });

    it('counts each defeat once as it happens, so a second shows only its own 3', () => {
      put(recordFloor(freshCampaign(), 0, { cleared: false, ticks: [], bosses: [] }));
      mount();
      click(/Floor 1\s*Record/);
      fireEvent.click(inDialog().getByRole('button', { name: 'No' }));
      expect(inDialog().getByText('1 defeat').nextSibling).toHaveTextContent('−3');
    });

    it('opens a cleared floor read-only, and edits it only after Edit this floor', () => {
      put(recordFloor(freshCampaign(), 0, { cleared: true, ticks: [2], bosses: [] }));
      mount();
      click(/Floor 1\s*1/);
      const hi = inDialog().getByRole('button', { name: 'HI ZEV!, 1 XP' });
      expect(hi).toHaveAttribute('aria-pressed', 'true');
      expect(inDialog().getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(inDialog().getByRole('button', { name: 'Slam Down a Potion, 1 XP' }));
      expect(inDialog().getByRole('button', { name: 'Slam Down a Potion, 1 XP' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(inDialog().queryByRole('button', { name: 'Save floor' })).not.toBeInTheDocument();
      fireEvent.click(inDialog().getByRole('button', { name: 'Edit this floor' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Slam Down a Potion, 1 XP' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Save floor' }));
      expect(saved().floors[0]).toEqual({ done: true, defeats: 0, ticks: [2, 3], bosses: [] });
    });

    it('lists Floor 3’s quests, and stops at the three floors in the box', () => {
      put(clearFloors(2));
      mount();
      click(/Floor 3\s*Record/);
      fireEvent.click(inDialog().getByRole('button', { name: 'Yes' }));
      expect(inDialog().getByRole('region', { name: 'Quests' })).toBeInTheDocument();
      fireEvent.click(inDialog().getByRole('button', { name: 'Save floor' }));
      expect(screen.getByText('Campaign complete')).toBeInTheDocument();
      expect(screen.getByText('Final score').nextSibling).toHaveTextContent('5');
      expect(screen.queryByRole('button', { name: /Floor 4/ })).not.toBeInTheDocument();
    });
  });

  describe('benefits', () => {
    const rich = () => {
      put(recordFloor(freshCampaign(), 0, { cleared: true, ticks: [0, 1, 2, 3, 4, 5], bosses: [] }));
      mount();
      click(/^Benefits/);
    };

    it('spends XP on a once-only benefit and gives it back when tapped again', () => {
      rich();
      const spendable = () => inDialog().getByText('Spendable XP').nextSibling;
      expect(spendable()).toHaveTextContent('7');
      fireEvent.click(inDialog().getByRole('button', { name: 'Remove a starting card, 5 XP' }));
      expect(spendable()).toHaveTextContent('2');
      fireEvent.click(inDialog().getByRole('button', { name: 'Remove a starting card, 5 XP' }));
      expect(spendable()).toHaveTextContent('7');
    });

    it('keeps each crawler’s benefits apart', () => {
      rich();
      fireEvent.click(inDialog().getByRole('button', { name: 'Master a level 1 card, 4 XP' }));
      fireEvent.click(inDialog().getByRole('button', { name: 'Princess Donut' }));
      expect(inDialog().getByRole('button', { name: 'Master a level 1 card, 4 XP' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(saved().once).toEqual([
        [false, true, false],
        [false, false, false],
      ]);
    });

    it('asks an upgrade’s gold cost, charges it plus the extra, and undoes the last one', () => {
      rich();
      fireEvent.click(inDialog().getByRole('button', { name: '+ gold + 1 XP' }));
      const asking = screen.getAllByRole('dialog').at(-1)!;
      expect(within(asking).getByText('Keep it for 3 XP', { exact: false })).toBeInTheDocument();
      fireEvent.click(within(asking).getByRole('button', { name: 'More gold cost' }));
      fireEvent.click(within(asking).getByRole('button', { name: 'Keep it for 4 XP' }));
      expect(saved().upgrades).toEqual([{ who: 0, benefit: 0, gold: 3 }]);
      expect(inDialog().getByText('Spendable XP').nextSibling).toHaveTextContent('3');
      fireEvent.click(
        inDialog().getByRole('button', { name: 'Fewer Upgrade on a Strike, Rest or New Achievement!, kept' }),
      );
      expect(saved().upgrades).toEqual([]);
      expect(inDialog().getByText('Spendable XP').nextSibling).toHaveTextContent('7');
    });
  });

  describe('a saved campaign', () => {
    it('is picked up as it was written', () => {
      put({ ...clearFloors(1), name: 'Donut & Carl' });
      mount();
      expect(screen.getByText('Donut & Carl · Hard · 2 crawlers')).toBeInTheDocument();
      expect(screen.getByText('Floor 2 is next')).toBeInTheDocument();
    });

    it.each([['text that is not JSON'], ['{"v":2}'], ['7']])('starts fresh from %s', (text) => {
      localStorage.setItem(KEY, text);
      mount();
      expect(screen.getByText('Floor 1 is next')).toBeInTheDocument();
    });
  });

  it('asks before a new campaign clears everything', () => {
    put(clearFloors(1));
    mount();
    click('New campaign');
    expect(ask).toHaveBeenCalledOnce();
    const [{ title, run }] = ask.mock.calls[0] as [{ title: string; run: () => void }];
    expect(title).toBe('Start a new campaign?');
    expect(screen.getByText('Floor 2 is next')).toBeInTheDocument();
    fireEvent.click(document.body);
    act(() => run());
    expect(screen.getByText('Floor 1 is next')).toBeInTheDocument();
  });
});
