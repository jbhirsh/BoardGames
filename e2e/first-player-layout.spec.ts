import { test, expect } from './fixtures';

// Measured, not eyeballed: a game's Who goes first page fills the page's
// column as the page before it does; each button's label and arrow sit as a
// group in the middle of it, 10px apart; and its menu is as wide as the
// button, with room between a row's text and its check.
test('Who goes first fills the page and its buttons and menus are set as designed', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await page.goto('/first/catan');
  const who = page.getByRole('button', { name: /^Who: Individual/ });
  await expect(who).toBeVisible();
  await who.click();
  await expect(who).toHaveAttribute('aria-expanded', 'true');
  const m = await who.evaluate((button) => {
    const page = button.closest('.rules-page')!;
    const css = getComputedStyle(page);
    const wrap = button.parentElement!;
    const menu = wrap.querySelector(':scope > div')!.getBoundingClientRect();
    const row = wrap.querySelector(':scope > div button')!;
    const text = document.createRange();
    text.selectNodeContents(row.firstChild!);
    const check = row.querySelector('svg')!.getBoundingClientRect();
    const buttons = [...wrap.parentElement!.querySelectorAll(':scope > div > button')].map((b) => {
      const box = b.getBoundingClientRect();
      const outer = b.firstElementChild!;
      const arrow = outer.querySelector(':scope > svg')!.getBoundingClientRect();
      const label = document.createRange();
      label.selectNode(outer.firstChild!);
      const l = label.getBoundingClientRect();
      return {
        gap: arrow.left - l.right,
        off: (l.left + arrow.right) / 2 - (box.left + box.width / 2),
      };
    });
    return {
      column: page.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
      row: wrap.parentElement!.getBoundingClientRect().width,
      menu: menu.width,
      button: button.getBoundingClientRect().width,
      textToCheck: check.left - text.getBoundingClientRect().right,
      buttons,
    };
  });
  expect(Math.abs(m.row - m.column)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.menu - m.button)).toBeLessThanOrEqual(1);
  expect(m.textToCheck).toBeGreaterThanOrEqual(10);
  expect(m.buttons).toHaveLength(3);
  for (const b of m.buttons) {
    expect(Math.abs(b.gap - 10)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(b.off)).toBeLessThanOrEqual(1);
  }
});
