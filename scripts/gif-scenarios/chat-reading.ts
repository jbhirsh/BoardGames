// The chat's reading line: it spins as if loading, then ticks.
//
//   npm run pr-gif -- scripts/gif-scenarios/chat-reading.ts
//
// The answer is a stub. main's line says "Reading" and stays.
import type { Scenario } from '../gif-types.ts';

/** The stub's answer, as the API streams one. */
const ANSWER = [
  'event: next',
  `data: ${JSON.stringify({ data: { askRules: 'Everyone picks one card, then passes the rest on.' } })}`,
  '',
  'event: complete',
  'data:',
  '',
  '',
].join('\n');

export default {
  name: 'chat-reading',
  path: '/rules/7-wonders',
  viewport: { width: 402, height: 874 },
  colorScheme: 'dark',
  setup: async (page) => {
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) =>
        route.request().postData()?.includes('askRules')
          ? route.fulfill({ status: 200, contentType: 'text/event-stream', body: ANSWER })
          : route.fallback(),
    );
  },
  ready: async (page) => {
    await page.getByRole('button', { name: 'Ask AI' }).waitFor();
  },
  play: async (page, gif) => {
    await gif.hold(800);
    await gif.click(page, page.getByRole('button', { name: 'Ask AI' }));
    const starters = page.getByRole('group', { name: 'Try asking' });
    await gif.hold(800);
    await gif.click(page, starters.getByRole('button', { name: 'How does a turn go?' }));
    await gif.hold(3000);
  },
} satisfies Scenario;
