// RulesChat on a phone (split from RulesChat.test.tsx).
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import RulesChatProvider, { AskAiPill as RulesChatToggle, RulesChatPanel } from '../components/RulesChat';
import { press } from './helpers/buttons';
import { stubMatchMedia } from './helpers/stubMatchMedia';

/** One chunk of the answer as the API streams it: a server-sent `next` event. */
const sse = (text: string) => `event: next\ndata: ${JSON.stringify({ data: { askRules: text } })}\n\n`;

vi.mock('../client/sentry', () => ({
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));

/** A streamed reply; a string chunk is sent as one event, as UTF-8 bytes, a byte array as is. */
function streamResponse(chunks: (string | Uint8Array)[]): Response {
  const encoder = new TextEncoder();
  let i = 0;
  const bytes = (c: string | Uint8Array) => (typeof c === 'string' ? encoder.encode(sse(c)) : c);
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: () =>
          i < chunks.length
            ? Promise.resolve({ done: false, value: bytes(chunks[i++]) })
            : Promise.resolve({ done: true, value: undefined }),
      }),
    },
  } as unknown as Response;
}

function openPanel() {
  press(document, 'Ask AI');
}

function send(question: string) {
  fireEvent.change(screen.getByPlaceholderText('Ask a question'), {
    target: { value: question },
  });
  press(document, 'Send');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('RulesChat', () => {
  describe('on a phone', () => {
    async function openCited(onCite: (href: string, quote: string) => boolean) {
      stubMatchMedia(true);
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(streamResponse(['Roll (p. 4).']))),
      );
      render(
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel
            slug="catan"
            gameName="Catan"
            citeLinks={(a) => a.replace('(p. 4)', '([p. 4](/x.pdf#page=4))')}
            isCitation={(h) => h.includes('#page=')}
            onCite={onCite}
          />
        </RulesChatProvider>,
      );
      openPanel();
      send('How?');
      return screen.findByRole('link', { name: 'p. 4' });
    }

    // The first answer drawn in a file compiles the chat's code, which no one test should be timed with.
    beforeAll(async () => {
      await openCited(() => true);
      cleanup();
      vi.unstubAllGlobals();
    });

    it('opens as a sheet that closes when a citation takes the reader to its page', async () => {
      const link = await openCited(() => true);
      expect(screen.getByRole('dialog', { name: 'Ask AI' })).toBeInTheDocument();
      fireEvent.click(link);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    });

    it('stays open for a citation the page does not take', async () => {
      const link = await openCited(() => false);
      fireEvent.click(link);
      expect(screen.getByRole('dialog', { name: 'Ask AI' })).toBeInTheDocument();
    });
  });
});
