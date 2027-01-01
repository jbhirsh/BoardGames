import type { Locator, Page } from '@playwright/test';
import { GAMES } from './games';
import { test, expect, stubOperation } from './fixtures';

// These tests are about the row's glide.
test.use({ reducedMotion: 'no-preference' });

/** The row of covers; its parent is the moving track that holds both copies. */
function track(page: Page): Locator {
  return page.getByRole('list', { name: 'Collection covers' });
}

/** How far the row has slid, from the track's computed transform. */
function slid(row: Locator): Promise<number> {
  return row.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el.parentElement!).transform).m41);
}

/** The reel animation's play state ('running' or 'paused'). */
function playState(row: Locator): Promise<string | undefined> {
  return row.evaluate((el) => el.parentElement!.getAnimations()[0]?.playState);
}

/** What could be holding the reel still, for a failure message: its animation, the pointer, focus and the track's classes. */
function whatHolds(row: Locator): Promise<string> {
  return row.evaluate((el) => {
    const track = el.parentElement!;
    const anim = track.getAnimations()[0];
    return JSON.stringify({
      playState: anim?.playState,
      pending: anim?.pending,
      rate: anim?.playbackRate,
      hovered: el.querySelectorAll('li:hover').length,
      focusWithin: !!track.closest('.group\\/view')?.matches(':focus-within'),
      active: document.activeElement?.tagName,
      cssPlayState: getComputedStyle(track).animationPlayState,
      hidden: document.hidden,
      cls: track.className.replace(/\s+/g, ' ').slice(0, 160),
    });
  });
}

/** Whether the reel has come to rest: paused, and no longer waiting for a frame to stop on. */
function atRest(row: Locator): Promise<boolean> {
  return row.evaluate((el) => {
    const anim = el.parentElement!.getAnimations()[0];
    return anim.playState === 'paused' && !anim.pending;
  });
}

/** Winds the reel to where the first copy of covers is on screen and holds it, so measurements stay put. */
async function windToCovers(row: Locator): Promise<void> {
  // The reel's animation is there only once the covers have rendered.
  await expect.poll(() => playState(row)).toBeDefined();
  await row.evaluate((el) => {
    const anim = el.parentElement!.getAnimations()[0];
    anim.playbackRate = 0;
    anim.currentTime = Number(anim.effect!.getComputedTiming().duration) - 1;
  });
}

test("the hero's covers glide sideways, and stop when paused", async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  // Every game once to a screen reader; the loop's second copy is hidden.
  await expect(page.getByRole('list', { name: 'Collection covers' }).getByRole('button')).toHaveCount(GAMES.length);
  await expect(page.getByRole('button', { name: 'Show Catan in the list' })).toHaveCount(1);

  const start = await slid(row);
  await expect.poll(() => slid(row)).toBeGreaterThan(start + 1);
  expect(await playState(row)).toBe('running');

  await page.getByRole('button', { name: 'Pause cover carousel' }).click();
  // Away from the row, so it isn't hover that holds it.
  await page.mouse.move(0, 0);
  // At rest, not just paused: a pause still waiting for its frame moves on.
  await expect.poll(() => atRest(row)).toBe(true);
  const held = await slid(row);
  await expect(page.getByRole('button', { name: 'Play cover carousel' })).toBeVisible();
  expect(await slid(row)).toBe(held);

  await page.getByRole('button', { name: 'Play cover carousel' }).click();
  await page.mouse.move(0, 0);
  await expect.poll(() => playState(row)).toBe('running');
  await expect.poll(() => slid(row)).toBeGreaterThan(held + 1);
});

test('the row holds still under the pointer', async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  await windToCovers(row);
  // Move the pointer by hand: hover() waits for motion to stop, which only hovering does.
  const box = (await page.getByRole('button', { name: 'Show Azul in the list' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => playState(row)).toBe('paused');
});

test('the covers and the gaps between hold the row still, not the room round it', async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  const covers = row.getByRole('button');
  // Held in place, so the covers stay where they were measured; the play
  // state still follows the stylesheet.
  await windToCovers(row);
  const a = (await covers.nth(5).boundingBox())!;
  const b = (await covers.nth(6).boundingBox())!;
  const x = a.x + a.width / 2;
  const y = a.y + a.height / 2;

  await page.mouse.move(x, y);
  await expect.poll(() => playState(row)).toBe('paused');
  // The gap between two covers: still held, or the row jumps along between them.
  await page.mouse.move((a.x + a.width + b.x) / 2, y);
  expect(await playState(row)).toBe('paused');
  // Just above the row and just under it, in the room for the lift and
  // the shadows.
  await page.mouse.move(x, a.y - 6);
  await expect.poll(() => playState(row)).toBe('running');
  await page.mouse.move(x, a.y + a.height + 12);
  expect(await playState(row)).toBe('running');
  // A cover's bottom edge, which its hover lift rises off: still held.
  await page.mouse.move(x, a.y + a.height - 1);
  await expect.poll(() => playState(row)).toBe('paused');
});

test("the row drags sideways, and the drag doesn't open a game", async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  await windToCovers(row);
  const cover = row.getByRole('button').nth(4);
  const name = (await cover.getAttribute('title'))!;
  const start = (await cover.boundingBox())!;
  const x = start.x + start.width / 2;
  const y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  // Where the cover came to rest under the pointer, a little on from
  // where it was found.
  await expect.poll(() => atRest(row)).toBe(true);
  const from = (await cover.boundingBox())!;

  await page.mouse.down();
  await page.mouse.move(x - 150, y, { steps: 10 });
  const to = (await cover.boundingBox())!;
  expect(to.x).toBeCloseTo(from.x - 150, 0);
  await page.mouse.up();
  const listed = page.getByRole('button', { name: `More about ${name}` });
  await expect(listed).not.toBeInViewport();
  await expect(listed).not.toBeFocused();

  // Let go and pointed away, it glides on the way it was pulled.
  await page.mouse.move(0, 0);
  await expect.poll(() => playState(row)).toBe('running');
  await expect.poll(async () => (await cover.boundingBox())!.x).toBeLessThan(to.x - 1);
});

test('pulled left, the row turns to glide left, coming round its loop', async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  const at = (ms: number) =>
    row.evaluate((el, t) => {
      el.parentElement!.getAnimations()[0].currentTime = t;
    }, ms);
  // Read the animation time once the row is drawn there. Around a wrap, time is missing or ahead
  // of the drawing for a frame. That is NaN, which the poll waits out.
  const time = () =>
    row.evaluate((el) => {
      const track = el.parentElement!;
      const anim = track.getAnimations()[0];
      if (!anim) return NaN;
      const now = Number(anim.currentTime);
      const lap = Number(anim.effect!.getComputedTiming().duration);
      const drawn = new DOMMatrixReadOnly(getComputedStyle(track).transform).m41;
      return Math.abs(drawn + (track.offsetWidth / 2) * (1 - now / lap)) < 1 ? now : NaN;
    });
  const lapOf = () =>
    row.evaluate((el) => Number(el.parentElement!.getAnimations()[0]?.effect?.getComputedTiming().duration));
  // Just after the page loads, the row may not be animating yet.
  await expect.poll(lapOf).toBeGreaterThan(0);
  const lap = await lapOf();
  // The middle of the row, whatever is under it: pressed, the row holds.
  const cover = (await row.getByRole('button').first().boundingBox())!;
  const x = page.viewportSize()!.width / 2;
  const y = cover.y + cover.height / 2;
  // Pulls the row 150px from where it is wound to, and lets go of it
  // with the pointer away. Wound well inside the lap, the row can't come
  // round its loop while it is watched.
  const pull = async (from: number, by: number) => {
    await at(from);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect.poll(() => atRest(row)).toBe(true);
    const held = await slid(row);
    await page.mouse.move(x + by, y, { steps: 10 });
    await expect.poll(() => slid(row)).toBeCloseTo(held + by, 0);
    const left = await slid(row);
    await page.mouse.up();
    await page.mouse.move(0, 0);
    // On failure the received value says what held the row still.
    await expect
      .poll(async () => ((await playState(row)) === 'running' ? 'running' : await whatHolds(row)))
      .toBe('running');
    return left;
  };

  const left = await pull(lap / 3, -150);
  await expect.poll(() => slid(row)).toBeLessThan(left - 1);

  // From the first lap's start, it wraps and carries on rather than finishing.
  await at(50);
  await expect.poll(time).toBeGreaterThan(lap / 2);
  expect(await playState(row)).toBe('running');
  const after = await slid(row);
  await expect.poll(() => slid(row)).toBeLessThan(after - 1);

  // Pulled right again, it turns back.
  const right = await pull(lap / 3, 150);
  await expect.poll(() => slid(row)).toBeGreaterThan(right + 1);
});

test("a press on a cover that doesn't move still opens its game", async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  await windToCovers(row);
  const cover = row.getByRole('button').nth(4);
  const name = (await cover.getAttribute('title'))!;
  const box = (await cover.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => playState(row)).toBe('paused');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: `More about ${name}` })).toBeFocused();
});

test("clicking a cover brings its game's row into view, ready for the keyboard", async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pause cover carousel' }).click();
  await windToCovers(track(page));
  await page.getByRole('button', { name: 'Show Azul in the list' }).click();
  const toggle = page.getByRole('button', { name: 'More about Azul' });
  await expect(toggle).toBeInViewport();
  await expect(toggle).toBeFocused();
});

test("a cover Tabbed to and pressed brings its game's card into view", async ({ page }) => {
  await page.goto('/?v=grid');
  const cover = page.getByRole('button', { name: 'Show Codenames in the list' });
  await cover.focus();
  await expect.poll(() => playState(track(page))).toBe('paused');
  // The row glides right, so the cover's copy can be off the left edge; its twin shows.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.hero-reel-cover[title="Codenames"]')].some((c) => {
          const r = c.getBoundingClientRect();
          return r.right > 0 && r.left < innerWidth;
        }),
      ),
    )
    .toBe(true);
  await page.keyboard.press('Enter');
  const name = page.getByRole('heading', { level: 3, name: 'Codenames' });
  await expect(name).toBeInViewport();
  await expect(name).toBeFocused();
});

test('the row is one Tab stop after its pause button, with arrow keys between covers', async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  const covers = row.getByRole('button');
  await page.getByRole('button', { name: 'Pause cover carousel' }).focus();
  await page.keyboard.press('Tab');
  await expect(covers.first()).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  // Wrapped round to the last cover, which the row winds into view.
  await expect(covers.last()).toBeFocused();
  await expect(covers.last()).toBeInViewport();
  await page.keyboard.press('Tab');
  // Out of the row in one step, not thirty.
  expect(await row.evaluate((el) => el.contains(document.activeElement))).toBe(false);
  await page.keyboard.press('Shift+Tab');
  await expect(covers.last()).toBeFocused();
});

/** The covers wearing a focus ring inside the row's visible stretch, by name, from either copy. */
function ringsOnScreen(row: Locator): Promise<(string | null)[]> {
  return row.evaluate((el) => {
    const view = el.closest('.hero-reel-view')!.getBoundingClientRect();
    return [...el.parentElement!.querySelectorAll('button')]
      .filter((b) => {
        const box = b.getBoundingClientRect();
        const middle = box.left + box.width / 2;
        return getComputedStyle(b).outlineStyle !== 'none' && middle > view.left && middle < view.right;
      })
      .map((b) => b.getAttribute('aria-label'));
  });
}

test('the cover the keyboard is on shows its ring on screen, at the start of the list too', async ({ page }) => {
  await page.goto('/');
  const row = track(page);
  const covers = row.getByRole('button');
  // The ring on screen is the focused cover's, and no other.
  const ringOn = async (i: number) => {
    await expect(covers.nth(i)).toBeFocused();
    const name = await covers.nth(i).getAttribute('aria-label');
    await expect.poll(() => ringsOnScreen(row)).toEqual([name]);
  };
  await page.getByRole('button', { name: 'Pause cover carousel' }).focus();
  await page.keyboard.press('Tab');
  await ringOn(0);
  // The first few can't be centered (the row slides left only), so their twins wear the ring.
  for (let i = 1; i < 6; i++) {
    await page.keyboard.press('ArrowRight');
    await ringOn(i);
  }
});

test('a cover whose game the filters hide clears them to show it', async ({ page }) => {
  await page.goto('/?q=catan');
  await page.getByRole('button', { name: 'Pause cover carousel' }).click();
  await windToCovers(track(page));
  await page.getByRole('button', { name: 'Show Azul in the list' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'More about Azul' })).toBeInViewport();
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the covers stand still in a row of favourites, with nothing to pause', async ({ page }) => {
    await page.goto('/');
    const row = track(page);
    await expect(page.getByRole('list', { name: 'Collection covers' }).getByRole('button')).toHaveCount(7);
    await expect(page.getByRole('button', { name: /cover carousel/ })).toHaveCount(0);
    expect(await playState(row)).toBeUndefined();
    expect(await slid(row)).toBe(0);
  });
});

test.describe('with a game open', () => {
  test.use({ viewport: { width: 402, height: 874 }, hasTouch: true });

  const open = async (page: Page, name: string) => {
    await page
      .getByRole('button', { name: `More about ${name}`, exact: true })
      .evaluate((el: HTMLElement) => el.click());
  };
  /** Both copies of a cover: distance off the window's middle, width and foot. */
  const coverBoxes = (page: Page, anchor: string) =>
    page.evaluate((to) => {
      return [...document.querySelectorAll(`.hero-reel [data-anchor="${to}"]`)].map((li) => {
        const box = li.getBoundingClientRect();
        const x = box.left + box.width / 2;
        return {
          off: Math.abs(x - innerWidth / 2),
          x,
          y: box.top + box.height / 2,
          width: box.width,
          bottom: box.bottom,
        };
      });
    }, anchor);
  const offMiddle = async (page: Page, anchor: string) =>
    Math.min(...(await coverBoxes(page, anchor)).map((b) => b.off));
  const widest = async (page: Page, anchor: string) =>
    Math.round(Math.max(...(await coverBoxes(page, anchor)).map((b) => b.width)));
  const coverBottom = async (page: Page, anchor: string) =>
    Math.max(...(await coverBoxes(page, anchor)).map((b) => b.bottom));
  const turned = (page: Page) =>
    page.evaluate(() => 'turned' in document.querySelector<HTMLElement>('.hero-reel')!.dataset);
  const top = (page: Page) => page.getByRole('dialog').evaluate((el) => el.getBoundingClientRect().top);
  /** Waits for the turn to end. Every cover loads as it starts, which can stall a CI runner for seconds. */
  const arrives = (page: Page, anchor: string) =>
    expect.poll(() => offMiddle(page, anchor), { timeout: 15_000 }).toBeLessThan(1);

  test('the row turns to it, larger in the middle and clear of the pop-up, and goes back', async ({ page }) => {
    await page.goto('/');
    const row = track(page);
    await windToCovers(row);
    await open(page, 'Pandemic');
    await arrives(page, 'game-pandemic');
    await expect.poll(() => widest(page, 'game-pandemic')).toBe(65);
    expect(await top(page)).toBeGreaterThan(await coverBottom(page, 'game-pandemic'));
    await expect(page.getByRole('button', { name: /cover carousel/ })).toHaveCSS('opacity', '0');

    // A tap on a side cover reaches the shade: the pop-up closes, and nothing else opens.
    const side = (await coverBoxes(page, 'game-7-wonders')).find((b) => b.x > 0 && b.x < 402)!;
    await page.mouse.click(side.x, side.y);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => turned(page)).toBe(false);
    await expect.poll(() => widest(page, 'game-pandemic')).toBe(48);
  });

  test('a link in the pop-up leaves the turned row for its page', async ({ page }) => {
    await page.goto('/');
    await open(page, 'Pandemic');
    await arrives(page, 'game-pandemic');
    await page.getByRole('dialog').getByRole('link', { name: 'Play' }).click();
    await expect(page).toHaveURL(/pandemic/);
    await expect(page.getByRole('heading', { level: 1, name: 'Pandemic' })).toBeVisible();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
  });

  test('a sheet opened over the pop-up is drawn above the turned row', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
    await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
    await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
    await page.goto('/');
    await open(page, 'Azul');
    await arrives(page, 'game-azul');
    // What is drawn on top at the middle cover. The row lets taps through, so it takes them for the look.
    const rowOnTop = async () => {
      const [cover] = (await coverBoxes(page, 'game-azul')).sort((a, b) => a.off - b.off);
      return page.evaluate(({ x, y }) => {
        const reel = document.querySelector<HTMLElement>('.hero-reel')!;
        reel.style.pointerEvents = 'auto';
        const hit = reel.contains(document.elementFromPoint(x, y));
        reel.style.pointerEvents = '';
        return hit;
      }, cover);
    };
    // Polled: nothing is hit while the pop-up's view transition still runs.
    await expect.poll(rowOnTop).toBe(true);
    await page.getByRole('dialog').getByRole('button', { name: 'Edit Azul' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(2);
    await expect.poll(rowOnTop).toBe(false);
  });

  test('a wishlist game turns the wishlist row', async ({ page }) => {
    await page.goto('/?c=want');
    const row = page.getByRole('list', { name: 'Wishlist covers' });
    await expect.poll(() => playState(row)).toBeDefined();
    const cover = row.getByRole('button').nth(3);
    const anchor = await cover.evaluate((el) => el.parentElement!.dataset.anchor!);
    await open(page, (await cover.getAttribute('title'))!);
    await arrives(page, anchor);
  });

  test('a paused row turns and stays paused', async ({ page }) => {
    await page.goto('/');
    const row = track(page);
    await page.getByRole('button', { name: 'Pause cover carousel' }).click();
    await open(page, 'Azul');
    await arrives(page, 'game-azul');
    await page.keyboard.press('Escape');
    await expect.poll(() => turned(page)).toBe(false);
    await expect(page.getByRole('button', { name: 'Play cover carousel' })).toBeVisible();
    expect(await playState(row)).toBe('paused');
  });

  test('the row stays put on a scrolled page and in a short window', async ({ page }) => {
    await page.goto('/');
    await windToCovers(track(page));
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
    await open(page, 'Azul');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => turned(page)).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.setViewportSize({ width: 402, height: 560 });
    await open(page, 'Azul');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => turned(page)).toBe(false);
  });

  test('a new window width centers the cover again', async ({ page }) => {
    await page.goto('/');
    await open(page, 'Azul');
    await arrives(page, 'game-azul');
    // Within the phone's widths: across them the list redraws, and its pop-up goes with it.
    await page.setViewportSize({ width: 640, height: 900 });
    await arrives(page, 'game-azul');
    expect(await top(page)).toBeGreaterThan(await coverBottom(page, 'game-azul'));
  });

  test.describe('with less motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('the row stays still and the pop-up opens where it would anyway', async ({ page }) => {
      await page.goto('/');
      await open(page, 'Azul');
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect.poll(() => turned(page)).toBe(false);
    });
  });
});
