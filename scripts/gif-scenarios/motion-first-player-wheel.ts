// Motion: the first-player wheel's spin and its new ease to a stop.
//
//   npm run pr-gif -- scripts/gif-scenarios/motion-first-player-wheel.ts
import { flow, toGame } from '../gif-flow.ts';

export default flow(
  'first-player-wheel',
  'phone',
  [
    ...toGame('Poetry for Neanderthals'),
    {
      tap: [
        (p) => p.getByRole('button', { name: 'Setup', exact: true }),
        (p) => p.getByRole('button', { name: '4', exact: true }),
      ],
    },
    {
      tap: [
        (p) => p.getByRole('link', { name: /Pick a player/ }),
        (p) => p.getByRole('button', { name: /Pick a player/ }),
      ],
    },
  ],
  [(p) => p.getByRole('button', { name: 'Spin' })],
  async (page, gif) => {
    await gif.click(page, page.getByRole('button', { name: 'Spin' }));
    await page.waitForTimeout(7000);
  },
);
