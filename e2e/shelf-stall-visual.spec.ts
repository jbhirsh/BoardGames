import { test, expect } from './fixtures';
import { layoutChecks } from './layout-check';
import { SCENARIOS, prepare, shoot } from './visual';

// Throwaway, never merged: the /shelf pop-ups that stalled the layout lint, shot and linted as the
// coverage run does them.
const shelf = SCENARIOS.find((s) => s.name === 'shelf-dustiest')!;

for (const slug of ['ticket-to-ride', '7-wonders', 'throw-throw-burrito']) {
  test(`shelf pop-up ${slug}`, async ({ page }, info) => {
    test.setTimeout(10 * 60_000);
    const check = layoutChecks(info.outputPath('layout-lint'))[0]!;
    check.watch(page);
    await prepare(page, 'light');
    await shelf.open(page);
    await page.locator(`#shelf-box-${slug}`).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shoot(page, `stall-${slug}`);
    const started = Date.now();
    const found = await check.find(page, `stall-${slug}-${info.repeatEachIndex}`);
    console.log(`LINT ${slug} ${info.repeatEachIndex} ${Date.now() - started}ms ${found.slice(0, 200)}`);
  });
}
