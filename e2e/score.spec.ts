import type { Locator } from '@playwright/test';
import type { Page } from '@playwright/test';
import { GAMES_WHO_WON } from './cards';
import { test, expect, stubOperation } from './fixtures';

/** Gets to the results the way a table does: the last player's See results. */
async function showResults(page: Page) {
  await page.getByRole('list', { name: 'Players' }).getByRole('button').last().click();
  await page.getByRole('button', { name: 'See results' }).click();
}

/** Opens the 7 Wonders calculator and presses Start, which locks the names in. */
async function openStarted(page: Page) {
  await page.goto('/score/7-wonders');
  await page.getByRole('button', { name: 'Start' }).click();
}

test('the 7 Wonders calculator totals a player and ranks the table', async ({ page }) => {
  await openStarted(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true })).toBeVisible();

  const field = (name: string | RegExp) => page.getByRole('spinbutton', { name });
  await field(/Military/).fill('5');
  await field(/Treasury/).fill('7'); // 7 coins: 2 VP
  await field('Wonder').fill('3');
  await field(/Civilian/).fill('10');
  await field(/Commercial/).fill('4');
  await field(/Guilds/).fill('6');
  // Science: 2² + 1² + 1² + 7 for the one full set = 13 VP.
  await field('tablets').fill('2');
  await field('compasses').fill('1');
  await field('gears').fill('1');

  await expect(page.getByText('2 VP', { exact: true })).toBeVisible();
  await expect(page.getByText('13 VP', { exact: true })).toBeVisible();
  // 5 + 2 + 3 + 10 + 4 + 6 + 13
  await expect(page.getByText('43 VP', { exact: true })).toBeVisible();

  await showResults(page);
  const sheet = page.getByRole('table', { name: 'Scores by category' });
  const row = (name: string) =>
    sheet.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
  await expect(row('Science').getByRole('cell')).toHaveText(['13', '0']);
  await expect(row('Total').getByRole('cell')).toHaveText(['43', '0']);
  await expect(row('Place').getByRole('cell')).toHaveText(['1st', '2nd']);
});

test('on a phone the score sheet scrolls sideways with the categories pinned', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/score/7-wonders');
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Add player' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await showResults(page);

  const sheet = page.getByRole('table', { name: 'Scores by category' });
  const military = sheet.getByRole('rowheader', { name: 'Military' });
  const before = (await military.boundingBox())!;
  // Seven players don't fit across a phone: the sheet scrolls, not the page.
  const scrolled = await sheet.evaluate((table) => {
    const wrap = table.parentElement!;
    wrap.scrollLeft = wrap.scrollWidth;
    return wrap.scrollLeft;
  });
  expect(scrolled).toBeGreaterThan(0);
  await expect(sheet.getByRole('columnheader', { name: 'Player 7' })).toBeInViewport();
  const after = (await military.boundingBox())!;
  expect(after.x).toBe(before.x);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Next passes the phone round the table and ends on the results', async ({ page }) => {
  await openStarted(page);
  await page.getByRole('spinbutton', { name: /Civilian/ }).fill('6');
  await page.getByRole('button', { name: 'Next: Player 2' }).click();
  // The next player's form takes focus, and their card lights.
  await expect(page.getByRole('button', { name: /^Player 2 / })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('spinbutton', { name: /Civilian/ })).toHaveValue('');
  await page.getByRole('spinbutton', { name: /Civilian/ }).fill('9');
  await page.getByRole('button', { name: 'See results' }).click();
  const total = page
    .getByRole('table', { name: 'Scores by category' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Total', exact: true }) });
  await expect(total.getByRole('cell')).toHaveText(['6', '9']);
});

test("Catan's pad keeps score as the table builds, and crowns the winner", async ({ page }) => {
  await page.goto('/score/catan');
  await page.getByRole('button', { name: 'Start' }).click();
  const tray = page.getByRole('region', { name: 'Player 1’s points' });
  await expect(tray).toContainText('2 of 10');
  await page.getByRole('button', { name: 'Add a city for Player 1' }).click();
  await expect(tray).toContainText('3 of 10');
  await page.getByRole('button', { name: 'Undo: Player 1 upgraded to a city' }).click();
  await expect(tray).toContainText('2 of 10');

  await page.getByRole('button', { name: /^Longest Road/ }).click();
  await page.getByRole('button', { name: /^Largest Army/ }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Add a card for Player 1' }).click();
  // Named by its region: the header has a status of its own while the games load.
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('Player 1 rules the island');
  // The game survives a reload.
  await page.reload();
  await expect(result).toContainText('Player 1 rules the island');
});

test('a round is won with one tap, and End game names the winner', async ({ page }) => {
  await stubOperation(page, 'Games', () => GAMES_WHO_WON);
  await page.goto('/score/cards-against-humanity');
  await page.getByRole('button', { name: 'Start' }).click();
  const won = page.getByRole('group', { name: 'Who won the black card?' });
  await won.getByRole('button', { name: 'Player 2' }).click();
  await page.getByRole('button', { name: 'Add round 1' }).click();
  await page.getByRole('button', { name: 'End game' }).click();
  const standings = page.getByRole('region', { name: 'Standings' });
  await expect(standings).toContainText('Player 2 wins.');
  // The called end survives a reload, and can be taken back.
  await page.reload();
  await expect(standings).toContainText('Player 2 wins.');
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(won).toBeVisible();
});

test('a game with no score calculator shows the not-found page', async ({ page }) => {
  await page.goto('/score/risk');
  await expect(page.getByRole('heading', { level: 1, name: 'No score calculator', exact: true })).toBeVisible();
  await expect(page.getByText("There's no score calculator for that game.")).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Score Calculator', exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Browse the collection' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Our Collection' })).toBeVisible();
});

test('a negative military score can be typed and the game survives a reload', async ({ page }) => {
  await openStarted(page);
  const field = (name: string | RegExp) => page.getByRole('spinbutton', { name });

  await field(/Military/).click();
  await page.keyboard.type('-2');
  await field(/Civilian/).click();
  await page.keyboard.type('7');
  await expect(field(/Military/)).toHaveValue('-2');
  await expect(field(/Civilian/)).toHaveValue('7');
  await expect(page.getByText('5 VP', { exact: true })).toBeVisible();

  await page.reload();
  await expect(field(/Military/)).toHaveValue('-2');
  await expect(page.getByText('5 VP', { exact: true })).toBeVisible();
});

// "107 VP" reads as one line, centered vertically and across. Science boxes hold only digits.
test('a score sits dead centre in its box', async ({ page }) => {
  await openStarted(page);
  // 7, 1 and 0 have no lopsided curve past the cap line or the baseline.
  const fields: [Locator, string][] = [
    [page.getByRole('spinbutton', { name: 'Treasury' }), '17'],
    [page.getByRole('spinbutton', { name: 'Wonder' }), '107'],
    [page.getByRole('spinbutton', { name: 'gears' }), '107'],
  ];
  for (const [field, value] of fields) {
    await field.fill(value);
    await page.getByRole('heading', { level: 1, name: 'Score Calculator', exact: true }).click();
    // The box as drawn: a box with a unit is the wrapper round its input.
    const box = await field.evaluateHandle((el) => el.closest('.sc-field') ?? el);
    const shot = (await box.screenshot()).toString('base64');
    // Where the digits stop: ink right of it is the unit's.
    const digitsEnd = await box.evaluate((el) => {
      const { left, width } = el.getBoundingClientRect();
      const unit = el.querySelector('.sc-unit');
      return unit ? unit.getBoundingClientRect().left - left : width;
    });
    // Ink bounds inside the 2px border against the box's middle.
    const off = await page.evaluate(
      async ({ png, digitsEnd }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, img.width, img.height);
        const bg = data[(4 * img.width + 4) * 4];
        const ink = (end: number) => {
          let top = Infinity,
            bottom = -1,
            left = Infinity,
            right = -1;
          for (let y = 4; y < img.height - 4; y++) {
            for (let x = 4; x < Math.min(end, img.width - 4); x++) {
              if (Math.abs(data[(y * img.width + x) * 4] - bg) > 80) {
                top = Math.min(top, y);
                bottom = Math.max(bottom, y + 1);
                left = Math.min(left, x);
                right = Math.max(right, x + 1);
              }
            }
          }
          return { x: (left + right - img.width) / 2, y: (top + bottom - img.height) / 2 };
        };
        return { x: ink(img.width).x, y: ink(Math.floor(digitsEnd)).y };
      },
      { png: shot, digitsEnd },
    );
    expect(Math.abs(off.x), `${value}: across`).toBeLessThanOrEqual(1);
    expect(Math.abs(off.y), `${value}: up and down`).toBeLessThanOrEqual(0.5);
  }
});

/**
 * Reads boxes in one go, as smooth scrolling could split positions. A unit box is measured by
 * its wrapper, which the input overflows, clipped.
 */
async function boxesOf(...locators: Locator[]) {
  const handles = await Promise.all(locators.map((l) => l.elementHandle()));
  return locators[0].page().evaluate(
    (els) =>
      els.map((el) => {
        const { x, y, width, height } = (el!.closest('.sc-field') ?? el!).getBoundingClientRect();
        return { x, y, width, height };
      }),
    handles,
  );
}

// A phone as wide as most, and as narrow as any still in use.
for (const [width, height] of [
  [390, 844],
  [320, 568],
]) {
  test(`on a ${width}px phone each box names its unit and a converted field shows its points on its label line`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openStarted(page);
    const field = (name: string) => page.getByRole('spinbutton', { name, exact: true });

    await expect(field('Wonder')).toHaveAccessibleDescription('VP');
    await expect(field('Treasury')).toHaveAccessibleDescription('coins 0 VP');
    await expect(field('tablets')).toHaveAccessibleDescription('0 VP');
    await expect(field('Treasury')).toHaveAttribute('inputmode', 'numeric');
    // Where the rows under each converted field sit on the page.
    const rows = async () =>
      Promise.all(
        ['Wonder', 'tablets'].map((name) =>
          field(name).evaluate((el) => el.getBoundingClientRect().top + window.scrollY),
        ),
      );
    const before = await rows();

    await field('Military').fill('-1');
    await field('Treasury').fill('10'); // 3 VP
    await field('Wonder').fill('7');
    await field('Civilian (Blue)').fill('14');
    await field('tablets').fill('3');
    await field('compasses').fill('2');
    await field('gears').fill('1'); // 9 + 4 + 1 + 7 = 21 VP

    await expect(page.getByText('3 VP', { exact: true })).toBeVisible();
    await expect(page.getByText('21 VP', { exact: true })).toBeVisible();
    await expect(field('Treasury')).toHaveAccessibleDescription('coins 3 VP');
    await expect(field('gears')).toHaveAccessibleDescription('21 VP');
    // -1 + 3 + 7 + 14 + 21
    await expect(page.getByText('44 VP', { exact: true })).toBeVisible();

    // Treasury's points sit in a box of their own on the coins box's line, to its right.
    const [coinsVP, coinsBox] = await boxesOf(page.getByText('3 VP', { exact: true }), field('Treasury'));
    expect(Math.abs(coinsVP.y - coinsBox.y), "Treasury's points on its box's line").toBeLessThan(2);
    expect(coinsVP.x).toBeGreaterThanOrEqual(coinsBox.x + coinsBox.width);
    // Science is its three symbols' boxes on the left and its points at the right edge, on their line.
    const [scienceVP, gears] = await boxesOf(page.getByText('21 VP', { exact: true }), field('gears'));
    // Points end at or past the boxes' right edge, or under them on the narrowest phones.
    expect(scienceVP.x + scienceVP.width, 'the science points at the right edge').toBeGreaterThan(
      gears.x + gears.width - 2,
    );
    // Nothing moved as the points grew from 0.
    expect(await rows()).toEqual(before);
    // The page doesn't pan.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

// The longest score each box takes in a real game.
const LONG_SCORES: [name: string, value: string][] = [
  ['Military', '-12'],
  ['Treasury', '99'],
  ['Wonder', '107'],
  ['Civilian (Blue)', '107'],
  ['Commercial (Yellow)', '107'],
  ['Guilds (Purple)', '107'],
];
// Their icons say which symbol; the unit is on the label line.
const SCIENCE_SCORES: [name: string, value: string][] = ['tablets', 'compasses', 'gears'].map((name) => [name, '12']);

/** A score box in one read: inner edges, the text's measured width and its unit. */
async function scoreBox(field: Locator) {
  return field.evaluate((el: HTMLInputElement) => {
    const box = el.closest('.sc-field') ?? el;
    const b = box.getBoundingClientRect();
    const bs = getComputedStyle(box);
    const i = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;white-space:pre;font-family:${s.fontFamily};font-size:${s.fontSize};font-variant-numeric:${s.fontVariantNumeric}`;
    probe.textContent = el.value;
    document.body.append(probe);
    const textWidth = probe.getBoundingClientRect().width;
    probe.remove();
    const content = {
      left: i.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft),
      right: i.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight),
      top: i.top + parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop),
      bottom: i.bottom - parseFloat(s.borderBottomWidth) - parseFloat(s.paddingBottom),
    };
    const unitEl = box.querySelector('.sc-unit');
    const u = unitEl?.getBoundingClientRect();
    return {
      width: b.width,
      inside: {
        left: b.left + parseFloat(bs.borderLeftWidth),
        right: b.right - parseFloat(bs.borderRightWidth),
        top: b.top + parseFloat(bs.borderTopWidth),
        bottom: b.bottom - parseFloat(bs.borderBottomWidth),
      },
      content,
      text: { left: (content.left + content.right - textWidth) / 2, width: textWidth },
      fontSize: s.fontSize,
      unit: u && {
        left: u.left,
        right: u.right,
        top: u.top,
        bottom: u.bottom,
        fontSize: getComputedStyle(unitEl!).fontSize,
      },
    };
  });
}

for (const width of [1280, 390, 375, 320]) {
  test(`at ${width}px each box shows a long score and its unit as one centred line`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openStarted(page);
    const field = (name: string) => page.getByRole('spinbutton', { name, exact: true });
    const widths = new Set<number>();
    for (const [name, value] of LONG_SCORES) {
      await field(name).fill(value);
      const { width: boxWidth, inside, content, text, fontSize, unit } = await scoreBox(field(name));
      widths.add(boxWidth);
      expect(text.width, `${name}: the input shows the whole score`).toBeLessThanOrEqual(
        content.right - content.left + 0.5,
      );
      expect(unit, `${name}: a unit in the box`).toBeDefined();
      expect(unit!.fontSize, `${name}: the unit as big as the score`).toBe(fontSize);
      // The unit follows the score after a space, on its line.
      expect(unit!.left, `${name}: a space before the unit`).toBeGreaterThan(content.right + 2);
      expect(
        Math.abs((unit!.top + unit!.bottom) / 2 - (content.top + content.bottom) / 2),
        `${name}: unit and score share a middle`,
      ).toBeLessThanOrEqual(1);
      // Score and unit centred as one, with room to spare on each side.
      expect(
        Math.abs((text.left + unit!.right) / 2 - (inside.left + inside.right) / 2),
        `${name}: centred in the box`,
      ).toBeLessThanOrEqual(1);
      expect(text.left - inside.left, `${name}: room left of the score`).toBeGreaterThanOrEqual(8);
      expect(inside.right - unit!.right, `${name}: room right of the unit`).toBeGreaterThanOrEqual(8);
      expect(unit!.top, `${name}: unit inside the box`).toBeGreaterThanOrEqual(inside.top);
      expect(unit!.bottom, `${name}: unit inside the box`).toBeLessThanOrEqual(inside.bottom);
    }
    // Every box with a unit is the same width.
    expect([...widths], 'one width for every box with a unit').toHaveLength(1);
    const scienceWidths: number[] = [];
    for (const [name, value] of SCIENCE_SCORES) {
      await field(name).fill(value);
      const { width: boxWidth, inside, content, text, unit } = await scoreBox(field(name));
      scienceWidths.push(boxWidth);
      expect(unit, `${name}: no unit in the box`).toBeUndefined();
      expect(text.width, `${name}: the score fits`).toBeLessThanOrEqual(content.right - content.left);
      expect(
        Math.abs((content.left + content.right) / 2 - (inside.left + inside.right) / 2),
        `${name}: the score is centred`,
      ).toBeLessThanOrEqual(1);
    }
    // On a wide screen the science boxes match the others; on a phone they
    // share their row in thirds.
    expect(
      scienceWidths.every((w) => widths.has(w)),
      'science boxes as wide as the others',
    ).toBe(width > 520);
    // The page doesn't pan.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('7 Wonders, Ticket to Ride and Dominion show their Scoring Rules before Start, while scoring and on the results', async ({
  page,
}) => {
  for (const slug of ['7-wonders', 'ticket-to-ride', 'dominion']) {
    await page.goto(`/score/${slug}`);
    const rules = page.getByRole('region', { name: 'Scoring rules' });
    await expect(rules).toBeVisible();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(rules).toBeVisible();
    await showResults(page);
    await expect(page.getByRole('region', { name: 'Results' })).toBeVisible();
    await expect(rules).toBeVisible();
  }
});

test("Europe's Ticket to Ride rules open Europe's rulebook", async ({ page }) => {
  await page.goto('/score/ticket-to-ride?map=europe');
  await page.getByRole('region', { name: 'Scoring rules' }).getByRole('button', { name: 'Scoring Rules' }).click();
  await expect(page.getByRole('link', { name: 'Rulebook, p.4' }).first()).toHaveAttribute('href', /europe/);
});
