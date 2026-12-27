// The owner’s play log (#627).
import { ownerLog, loggedPlays, saveNames, type Scenario } from './kit';
import { expect } from '../fixtures';

/** The owner's play log (#627): its page and its sheet. */
export const PLAY_LOG: Scenario[] = [
  {
    name: 'plays-page',
    open: async (page) => {
      await ownerLog(page);
      await expect(page.getByRole('heading', { name: 'November' })).toBeVisible();
    },
  },
  {
    name: 'plays-game',
    open: async (page) => {
      await ownerLog(page, loggedPlays(), '/plays?game=7-wonders');
      await expect(page.getByText('2 plays')).toBeVisible();
    },
  },
  {
    name: 'plays-empty',
    open: async (page) => {
      await ownerLog(page, []);
      await expect(page.getByText('No plays yet')).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-coop',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await page
        .getByRole('dialog', { name: 'Log a play' })
        .getByRole('button', { name: 'Pandemic', exact: true })
        .click();
      await expect(page.getByRole('radio', { name: 'We lost' })).toBeAttached();
    },
  },
  {
    name: 'plays-sheet-players',
    open: async (page) => {
      await saveNames(page, ['Leo', 'Lena', 'Priya']);
      await ownerLog(page);
      await page.getByRole('button', { name: /^7 Wonders.*Today/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      const players = page.getByRole('dialog', { name: 'Who played' });
      await players.getByRole('button', { name: 'Add player' }).click();
      await players.getByRole('combobox').nth(3).fill('L');
      // the centered sheet grew under the pointer, which would hover whatever slid beneath it
      await page.mouse.move(0, 0);
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-winner',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: /^Codenames/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      await expect(page.getByRole('checkbox', { name: 'Ana' })).toBeChecked();
    },
  },
];
