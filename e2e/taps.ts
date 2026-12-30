// How far a control takes a tap, probed on the page (both phone specs).
import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

/** A control's tap reach each way, including any invisible area (tapTargetClass), probed pixel by pixel. */
const tapArea = (control: Locator) =>
  control.evaluate((el: Element) => {
    const r = el.getBoundingClientRect();
    const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
    const hits = (x: number, y: number) => {
      const at = document.elementFromPoint(x, y);
      return at !== null && el.contains(at);
    };
    const reach = (dx: number, dy: number) => {
      let d = 0;
      while (d < 40 && hits(cx + dx * (d + 1), cy + dy * (d + 1))) d++;
      return d;
    };
    return { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 };
  });

/** Waits until finite animations end, as a moving row or sheet would cut a tap area short. */
export const atRest = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState !== 'finished').length,
      ),
    )
    .toBe(0);

/** Each control takes a tap 44px each way. */
export const takesTaps44 = async (controls: Locator[]) => {
  for (const control of controls) {
    // Centered: at the edge, the tap area gets cut off.
    await control.evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await atRest(control.page());
    const area = await tapArea(control);
    const name = await control.evaluate((el: Element) => el.getAttribute('aria-label') ?? el.textContent ?? '');
    expect(area.height, name).toBeGreaterThanOrEqual(44);
    expect(area.width, name).toBeGreaterThanOrEqual(44);
  }
};
