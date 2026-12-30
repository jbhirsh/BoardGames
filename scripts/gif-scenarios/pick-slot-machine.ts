// Pick for us's slot machine: flicked down, it spins and lands on a game.
//
//   npm run pr-gif -- scripts/gif-scenarios/pick-slot-machine.ts
import { present } from '../../shared/must.ts';
import { landed, pickScenario } from '../gif-pick.ts';

/** How long the finger takes over its flick. */
const FLICK_MS = 150;

/**
 * Run in the page. Events are a frame apart, or slow frames would turn the flick into a drag.
 * The spin takes its shortest, so the GIF stays small.
 */
const FRAME_APART = `{
  Math.random = () => 0;
  let last = 0;
  const times = new WeakMap();
  Object.defineProperty(PointerEvent.prototype, 'timeStamp', {
    get() {
      const at = times.get(this) ?? (last += 16);
      times.set(this, at);
      return at;
    },
  });
}`;

export default pickScenario('pick-slot-machine', 'Slot machine', async (page, gif, dialog) => {
  // Long enough for the wheel to give its nudge.
  await gif.hold(2000);
  const wheel = present(await dialog.getByTestId('wheel').boundingBox());
  const x = wheel.x + wheel.width / 2;
  await page.evaluate(FRAME_APART);
  // gif.drag holds still before it lets go, which is no flick.
  await gif.glide(page, { x, y: wheel.y + wheel.height * 0.25 });
  await page.mouse.down();
  await gif.glide(page, { x, y: wheel.y + wheel.height * 0.75 }, FLICK_MS);
  await page.mouse.up();
  await landed(gif, dialog);
});
