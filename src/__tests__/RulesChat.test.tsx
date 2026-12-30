import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import * as Sentry from '../client/sentry';
import { MemoryRouter } from 'react-router';
import RulesChatProvider, { HISTORY_SENT, AskAiPill as RulesChatToggle, RulesChatPanel } from '../components/RulesChat';
import { FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';
import { press } from './helpers/buttons';
import { loaded } from './helpers/loaded';
import { stubMatchMedia } from './helpers/stubMatchMedia';

/** The variables the chat sent with its askRules subscription on a fetch call. */
interface ChatBody {
  slug: string;
  message: string;
  history: { role: string; content: string }[];
  parts?: string[];
}
function sentBody(fetchMock: { mock: { calls: unknown[][] } }, call: number): ChatBody {
  const init = fetchMock.mock.calls[call][1] as RequestInit;
  return (JSON.parse(init.body as string) as { variables: ChatBody }).variables;
}

/** One chunk of the answer as the API streams it: a server-sent `next` event. */
const sse = (text: string) => `event: next\ndata: ${JSON.stringify({ data: { askRules: text } })}\n\n`;

/** A refusal as the API streams it: the status and one `next` event carrying the error. */
const refusal = (status: number, code: string, message = 'refused') =>
  new Response(
    `event: next\ndata: ${JSON.stringify({ errors: [{ message, extensions: { code } }] })}\n\nevent: complete\ndata:\n\n`,
    {
      status,
      headers: { 'Content-Type': 'text/event-stream' },
    },
  );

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

function setup(parts?: string[], scope?: string) {
  render(
    <RulesChatProvider>
      <RulesChatToggle />
      <RulesChatPanel slug="cranium" gameName="Cranium" parts={parts} scope={scope} />
    </RulesChatProvider>,
  );
}

/**
 * The chat's one can't-answer live region, so the notice inside isn't
 * another.
 */
function statusRegion(): HTMLElement {
  return screen.getByPlaceholderText('Ask a question').closest('form')!.previousElementSibling as HTMLElement;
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

// Under load a frame can precede the box's re-enable; running at once
// forces that.
function frameAtOnce() {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
}

describe('RulesChat', () => {
  it('hides the panel until toggled open, then shows the welcome message', () => {
    setup();
    expect(screen.queryByPlaceholderText('Ask a question')).toBeNull();
    openPanel();
    expect(screen.getByText('Hi! Ask me anything about the rules for Cranium.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close Ask AI' })).toBeInTheDocument();
  });

  it('loads no picture an answer names, keeping its words', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['See ![the board](https://evil.example/x.png?q=1) now.']))),
    );
    setup();
    openPanel();
    send('How do you set up?');
    await loaded(import('react-markdown'));
    await screen.findByText(/See the board now\./, { ignore: '[data-testid="rules-chat-spoken"]' });
    expect(document.querySelector('img')).toBeNull();
  });

  it('sends only the last HISTORY_SENT messages of a long conversation', async () => {
    let n = 0;
    const fetchMock = vi.fn(() => Promise.resolve(streamResponse([`Answer ${++n}.`])));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    for (let q = 1; q <= 5; q++) {
      send(`Question ${q}?`);
      expect(await screen.findByText(`Answer ${q}.`)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByPlaceholderText('Ask a question')).toBeEnabled());
    }
    // Four exchanges before the fifth question: eight messages, the newest kept.
    const body = sentBody(fetchMock, 4);
    expect(body.history).toHaveLength(HISTORY_SENT);
    expect(body.history.at(-1)).toEqual({ role: 'MODEL', content: 'Answer 4.' });
    expect(body.history[0]).toEqual({ role: 'USER', content: `Question ${5 - HISTORY_SENT / 2}?` });
  });

  it('reads a whole answer to a screen reader, once, without its markdown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['**4** or more ', 'players.']))),
    );
    setup();
    openPanel();
    const spoken = screen.getByTestId('rules-chat-spoken');
    expect(spoken).toHaveAttribute('aria-live', 'polite');
    expect(spoken).toBeEmptyDOMElement();
    send('How many players?');
    await waitFor(() => expect(spoken).toHaveTextContent('Assistant: 4 or more players.'));
    // Emptied for the next question, so the same answer is read again.
    send('How many players?');
    expect(spoken).toBeEmptyDOMElement();
  });

  it('keeps focus in the box while a question typed there is answered', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['4 or more players.']))),
    );
    setup();
    openPanel();
    const box = screen.getByPlaceholderText('Ask a question');
    box.focus();
    send('How many players?');
    expect(box).toHaveAttribute('readonly');
    expect(box).toHaveFocus();
    await waitFor(() => expect(box).not.toHaveAttribute('readonly'));
    expect(box).toHaveFocus();
  });

  it('moves focus to the box from a Send button that asking turns off', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    setup();
    openPanel();
    const box = screen.getByPlaceholderText('Ask a question');
    fireEvent.change(box, { target: { value: 'How many players?' } });
    const button = screen.getByRole('button', { name: 'Send' });
    button.focus();
    fireEvent.click(button);
    expect(box).toHaveFocus();
  });

  it('disables Send while the input is empty', () => {
    setup();
    openPanel();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), {
      target: { value: 'How many players?' },
    });
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('streams an answer into an assistant bubble', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(streamResponse(['4 or more ', 'players.'])));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    send('How many players?');

    expect(screen.getByText('How many players?')).toBeInTheDocument();
    expect(await screen.findByText('4 or more players.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/graphql',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      }),
    );
    const posted = (fetchMock.mock.calls as unknown[][])[0][1] as RequestInit;
    expect((JSON.parse(posted.body as string) as { operationName: string }).operationName).toBe('AskRules');
    const body = sentBody(fetchMock, 0);
    expect(body).toEqual({ slug: 'cranium', message: 'How many players?', history: [] });
    await waitFor(() => expect(screen.getByPlaceholderText('Ask a question')).toBeEnabled());
  });

  it('hands on each answer once it is whole, with the tab it was asked on', async () => {
    const onAnswer = vi.fn();
    let finish = () => {};
    const rest = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let i = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: async () => {
                i++;
                if (i === 1) return { done: false, value: new TextEncoder().encode(sse('Robber moves ')) };
                if (i === 2) {
                  await rest;
                  return { done: false, value: new TextEncoder().encode(sse('(Catan p. 5).')) };
                }
                return { done: true, value: undefined };
              },
            }),
          },
        }),
      ),
    );
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" tab="cities-and-knights" onAnswer={onAnswer} />
      </RulesChatProvider>,
    );
    openPanel();
    send('A 7?');
    await screen.findByText(/Robber moves/);
    // Not while it is still coming in.
    expect(onAnswer).not.toHaveBeenCalled();
    await act(() => Promise.resolve(finish()));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('Robber moves (Catan p. 5).', 'cities-and-knights'));
    // Once, however often the panel draws again.
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'And then?' } });
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('hands on nothing for a failed question', async () => {
    const onAnswer = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" onAnswer={onAnswer} />
      </RulesChatProvider>,
    );
    openPanel();
    send('A 7?');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  // The stream splits anywhere, even mid multi-byte character, which must
  // be joined.
  it('joins a character split across two chunks', async () => {
    const bytes = new TextEncoder().encode(sse('Lead the 10 of ♠ — café rules.'));
    const cut = bytes.indexOf(0xe2) + 1; // one byte into the three-byte ♠
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse([bytes.slice(0, cut), bytes.slice(cut)]))),
    );
    setup();
    openPanel();
    send('Which suit leads?');

    expect(await screen.findByText('Lead the 10 of ♠ — café rules.')).toBeInTheDocument();
    expect(screen.queryByText(/\uFFFD/)).toBeNull();
  });

  it('drops an answer whose stream breaks off partway through an event, and offers Retry', async () => {
    const bytes = new TextEncoder().encode(sse('Spades ♠'));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse([sse('Lead '), bytes.slice(0, -4)]))),
    );
    setup();
    openPanel();
    send('Which suit?');

    expect(await screen.findByRole('alert')).toHaveTextContent('Sorry, something went wrong. Please try again.');
    expect(screen.queryByText(/Lead/)).toBeNull();
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(expect.any(SyntaxError), {
      tags: { slug: 'cranium' },
    });
  });

  it('reads the answer whole however the reads split the events, ignoring keep-alives, until it completes', async () => {
    const text = `:\n\n${sse('Four ')}${sse('to ')}${sse('eight.')}event: complete\ndata:\n\n${sse('never read')}`;
    const bytes = new TextEncoder().encode(text);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse([bytes.slice(0, 7), bytes.slice(7, 61), bytes.slice(61)]))),
    );
    setup();
    openPanel();
    send('How many?');
    expect(await screen.findByText('Four to eight.')).toBeInTheDocument();
    expect(screen.queryByText(/never read/)).toBeNull();
  });

  it('treats an error inside the stream as a fault of ours', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          streamResponse([
            new TextEncoder().encode(
              `event: next\ndata: ${JSON.stringify({ errors: [{ message: 'boom', extensions: { code: 'X' } }] })}\n\n`,
            ),
          ]),
        ),
      ),
    );
    setup();
    openPanel();
    send('How many?');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sorry, something went wrong. Please try again.');
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(new Error('rules chat stream error: X'), {
      tags: { slug: 'cranium' },
    });
  });

  it('says what it is reading when told, and nothing when not', () => {
    setup(['game-2'], 'Reading Game 2, plus Game 1…');
    openPanel();
    expect(screen.getByText('Reading Game 2, plus Game 1…').closest('p')).toHaveClass('rules-chat-scope');
  });

  it('shows no reading line without a scope', () => {
    setup();
    openPanel();
    expect(document.querySelector('.rules-chat-scope')).toBeNull();
  });

  it("names the rulebooks to read along with the game's own", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(streamResponse(['ok'])));
    vi.stubGlobal('fetch', fetchMock);
    setup(['cities-and-knights']);
    openPanel();
    send('How do knights work?');
    await screen.findByText('ok');
    const body = sentBody(fetchMock, 0);
    expect(body).toEqual({
      slug: 'cranium',
      message: 'How do knights work?',
      history: [],
      parts: ['cities-and-knights'],
    });
  });

  it('links the tabs an answer names, once the answer is in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(["That's in the 5 6 Player Extension."]))),
    );
    const linksFor = vi.fn((answer: string) =>
      answer.includes('Extension') ? [{ label: '5–6 Player Extension', to: '/rules/catan/5-6-player-extension' }] : [],
    );
    render(
      <MemoryRouter>
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel slug="catan" gameName="Catan" linksFor={linksFor} />
        </RulesChatProvider>
      </MemoryRouter>,
    );
    openPanel();
    // The greeting names no tab and is never checked.
    expect(screen.queryByRole('link')).toBeNull();
    send('How do we play with 5?');
    const link = await screen.findByRole('link', { name: 'Open 5–6 Player Extension' });
    expect(link).toHaveAttribute('href', '/rules/catan/5-6-player-extension');
    expect(linksFor).not.toHaveBeenCalledWith('Hi! Ask me anything about the rules for Catan.');
  });

  it('opens a tab an answer names in place, with the state it is given', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(["That's in the 5 6 Player Extension."]))),
    );
    const router = renderRouted(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          linksFor={() => [
            { label: '5–6 Player Extension', to: '/rules/catan/5-6-player-extension', state: FROM_LIST },
          ]}
        />
      </RulesChatProvider>,
      ['/', { pathname: '/rules/catan', state: FROM_LIST }],
      '/rules/catan',
    );
    openPanel();
    send('How do we play with 5?');
    fireEvent.click(await screen.findByRole('link', { name: 'Open 5–6 Player Extension' }));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location).toMatchObject({
      pathname: '/rules/catan/5-6-player-extension',
      state: { fromList: true },
    });
  });

  it("opens an answer's page citations in a tab of their own", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Roll two dice (p. 4).']))),
    );
    const citeLinks = (answer: string) => answer.replace('(p. 4)', '([p. 4](/rules/catan.pdf#page=4))');
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" citeLinks={citeLinks} />
      </RulesChatProvider>,
    );
    openPanel();
    send('How many dice?');
    const link = await screen.findByRole('link', { name: 'p. 4' });
    expect(link).toHaveAttribute('href', '/rules/catan.pdf#page=4');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it("names a citation by its text and its rulebook, and leaves any other link's title alone", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(streamResponse(['Roll two dice (p. 4). See [the FAQ](https://example.com/faq "Our FAQ").'])),
      ),
    );
    const citeLinks = (answer: string) =>
      answer.replace('(p. 4)', '([p. 4](/rules/catan.pdf#page=4 "p. 4, Base game"))');
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          citeLinks={citeLinks}
          isCitation={(href) => href.includes('#page=')}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('How many dice?');
    const link = await screen.findByRole('link', { name: 'p. 4, Base game' });
    expect(link).toHaveTextContent('p. 4');
    expect(link).not.toHaveAttribute('title');
    const faq = screen.getByRole('link', { name: 'the FAQ' });
    expect(faq).toHaveAttribute('title', 'Our FAQ');
    expect(faq).not.toHaveAttribute('aria-label');
  });

  it('draws a page citation as a chip, with no parentheses round it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['You win together (p. 4, 9). Then (p. 2).']))),
    );
    const citeLinks = (answer: string) =>
      answer.replace('(p. 4, 9)', '([p. 4](/rules/catan.pdf#page=4), [p. 9](/rules/catan.pdf#page=9))');
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" citeLinks={citeLinks} isCitation={(h) => h.includes('#page=')} />
      </RulesChatProvider>,
    );
    openPanel();
    send('How do we win?');
    const four = await screen.findByRole('link', { name: 'p. 4' });
    const bubble = four.closest('.rules-chat-bubble')!;
    expect(four).toHaveAttribute('data-cite');
    expect(screen.getByRole('link', { name: 'p. 9' })).toHaveAttribute('data-cite');
    expect(bubble.textContent).toBe('You win together\np. 4 p. 9 Then (p. 2).');
  });

  it('takes the parentheses and full stop only from a group of citations that closes there', async () => {
    const answer = [
      'A ([p. 4](/x.pdf#page=4)) and ([p. 5](/x.pdf#page=5)).',
      'B ([p. 6](/x.pdf#page=6)).x',
      'C ([p. 7](/x.pdf#page=7)) tail ([p. 8](/x.pdf#page=8) plus words) () (no)',
      'D ([p. 1](/x.pdf#page=1  "Two spaces"), [p. 2](/x.pdf#page=2) and [p. 3](/x.pdf#page=3)).  E',
      'F ([p. 9](/x.pdf#page=9)).',
      'G ([p. 1](/x.pdf#page=1))  x',
      'H ([p. 2](/x.pdf#page=2))x',
    ].join('\n\n');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['ignored']))),
    );
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          citeLinks={() => answer}
          isCitation={(h) => h.includes('#page=')}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('Where?');
    const bubble = (await screen.findByRole('link', { name: 'p. 4' })).closest('.rules-chat-bubble')!;
    const paragraphs = [...bubble.querySelectorAll('p')].map((el) => el.textContent);
    expect(paragraphs).toEqual([
      'A\np. 4 and\np. 5',
      'B\np. 6.x',
      'C\np. 7 tail (p. 8 plus words) () (no)',
      'D\np. 1 p. 2 p. 3  E',
      'F\np. 9',
      'G\np. 1  x',
      'H\np. 2x',
    ]);
  });

  it('takes the Ask AI pill away while the chat is open', () => {
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" />
      </RulesChatProvider>,
    );
    expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    openPanel();
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close Ask AI' }));
    expect(screen.getByRole('button', { name: 'Ask AI' })).toHaveFocus();
  });

  it('hands focus back to the pill when the phone sheet closes', () => {
    stubMatchMedia(true);
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" />
      </RulesChatProvider>,
    );
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Close Ask AI' }));
    expect(screen.getByRole('button', { name: 'Ask AI' })).toHaveFocus();
  });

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

  it('is a card, not a sheet, wider than a phone, and stays open when a citation is taken', async () => {
    stubMatchMedia(false);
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
          onCite={() => true}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('How?');
    fireEvent.click(await screen.findByRole('link', { name: 'p. 4' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByPlaceholderText('Ask a question')).toBeInTheDocument();
  });

  it('lets the page take a citation it can show in place, and leaves the rest to open the PDF', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(streamResponse(['Roll (p. 4), trade (p. 9), see [the FAQ](https://example.com/faq).'])),
      ),
    );
    const citeLinks = (answer: string) => answer.replace(/\(p\. (\d)\)/g, '([p. $1](/rules/catan.pdf#page=$1))');
    const onCite = vi.fn((href: string) => href.endsWith('=4'));
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          citeLinks={citeLinks}
          isCitation={(href) => href.includes('#page=')}
          onCite={onCite}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('How do turns go?');
    const four = await screen.findByRole('link', { name: 'p. 4' });
    const nine = screen.getByRole('link', { name: 'p. 9' });
    // fireEvent returns false when the click's default was prevented.
    expect(fireEvent.click(four)).toBe(false);
    // With the words of the answer each citation closes.
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=4', 'Roll');
    expect(fireEvent.click(nine)).toBe(true);
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=9', 'trade');
    // Deliberate new tabs, and non-citation links, go to the browser.
    onCite.mockClear();
    for (const how of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      expect(fireEvent.click(four, how)).toBe(true);
    }
    expect(fireEvent.click(screen.getByRole('link', { name: 'the FAQ' }))).toBe(true);
    expect(onCite).not.toHaveBeenCalled();
  });

  it('hands over the words a citation closes from its own list item, formatting and all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          streamResponse(['Two things:\n\n- Roll **two** dice (p. 3).\n- On a 7, move the robber (p. 4).']),
        ),
      ),
    );
    const citeLinks = (answer: string) => answer.replace(/\(p\. (\d)\)/g, '([p. $1](/rules/catan.pdf#page=$1))');
    const onCite = vi.fn(() => true);
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          citeLinks={citeLinks}
          isCitation={(href) => href.includes('#page=')}
          onCite={onCite}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('How do turns go?');
    fireEvent.click(await screen.findByRole('link', { name: 'p. 4' }));
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=4', 'On a 7, move the robber');
    fireEvent.click(screen.getByRole('link', { name: 'p. 3' }));
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=3', 'Roll two dice');
  });

  it("reads each answer's links against the tab it was asked on, even one still streaming", async () => {
    const encoder = new TextEncoder();
    let release = () => {};
    const replies = [['First (p. 1).'], ['Second ', '(p. 2).']];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        const chunks = replies.shift()!;
        let i = 0;
        return Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: async () => {
                // The second reply waits halfway until the test lets it go on.
                if (chunks.length === 2 && i === 1)
                  await new Promise<void>((resolve) => {
                    release = resolve;
                  });
                return i < chunks.length
                  ? { done: false, value: encoder.encode(sse(chunks[i++])) }
                  : { done: true, value: undefined };
              },
            }),
          },
        } as unknown as Response);
      }),
    );
    const citeLinks = vi.fn((answer: string, tab?: string) => answer.replace(/\((p\. \d)\)/, `([$1 on ${tab}](/x))`));
    const linksFor = vi.fn<(answer: string, tab?: string) => { label: string; to: string }[]>(() => []);
    const panel = (tab: string) => (
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" tab={tab} citeLinks={citeLinks} linksFor={linksFor} />
      </RulesChatProvider>
    );
    const { rerender } = render(panel('base'));
    openPanel();
    send('One?');
    expect(await screen.findByRole('link', { name: 'p. 1 on base' })).toBeInTheDocument();
    send('Two?');
    await screen.findByText(/Second/);
    // The tab changes while the second answer is still coming in.
    rerender(panel('knights'));
    await act(() => Promise.resolve(release()));
    expect(await screen.findByRole('link', { name: 'p. 2 on base' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'p. 1 on base' })).toBeInTheDocument();
    expect(linksFor).toHaveBeenLastCalledWith('Second (p. 2).', 'base');
    // The greeting, asked on no tab, goes by the one on screen.
    expect(citeLinks).toHaveBeenCalledWith('Hi! Ask me anything about the rules for Catan.', 'knights');
  });

  it('offers starter questions until the first is asked, and asks the one tapped', async () => {
    frameAtOnce();
    const fetchMock = vi.fn(() => Promise.resolve(streamResponse(['Deal 7 each.'])));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" starters={['How do we set up for 4 players?', 'How do you win?']} />
      </RulesChatProvider>,
    );
    openPanel();
    expect(screen.getByRole('group', { name: 'Try asking' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'How do we set up for 4 players?' }));

    expect(await screen.findByText('Deal 7 each.')).toBeInTheDocument();
    const body = sentBody(fetchMock, 0);
    expect(body).toEqual({ slug: 'uno', message: 'How do we set up for 4 players?', history: [] });
    expect(screen.queryByRole('group', { name: 'Try asking' })).toBeNull();
    // The tapped button is gone; focus comes back to the box.
    await waitFor(() => expect(screen.getByPlaceholderText('Ask a question')).toHaveFocus());
  });

  it('leaves a half-typed question in the box when a starter is tapped', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Sure.']))),
    );
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" starters={['How do you win?']} />
      </RulesChatProvider>,
    );
    openPanel();
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Can I stack' } });
    fireEvent.click(screen.getByRole('button', { name: 'How do you win?' }));
    await screen.findByText('Sure.');
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('Can I stack');
  });

  it('shows no starters when given none', () => {
    setup();
    openPanel();
    expect(screen.queryByRole('group', { name: 'Try asking' })).toBeNull();
  });

  it('shows the error bubble and reports to Sentry on a non-OK response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByText('Sorry, something went wrong. Please try again.')).toBeInTheDocument();
    expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledWith(
      'rules chat request failed: HTTP 500',
      expect.objectContaining({ level: 'error', tags: { slug: 'cranium' } }),
    );
  });

  it("reports a fault of ours that is no network's doing, though it is a TypeError before any answer", async () => {
    // A 200 with no body to read: the code's fault, not the visitor's network.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true, body: null } as unknown as Response)),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByRole('alert')).toHaveTextContent('Sorry, something went wrong. Please try again.');
    expect(statusRegion()).toBeEmptyDOMElement();
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(
      expect.any(TypeError),
      expect.objectContaining({ tags: { slug: 'cranium' } }),
    );
  });

  it('shows the error bubble and reports to Sentry when fetch throws', async () => {
    const boom = new Error('network down');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        return Promise.reject(boom);
      }),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByText('Sorry, something went wrong. Please try again.')).toBeInTheDocument();
    expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(
      boom,
      expect.objectContaining({ tags: { slug: 'cranium' } }),
    );
  });

  it('puts a failed question back in the box and retries it without repeating it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce(streamResponse(['Four to eight.']));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByRole('alert')).toHaveTextContent('Sorry, something went wrong. Please try again.');
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many players?');
    // The question comes out of the transcript so a retry doesn't show it twice.
    expect(screen.queryByText('How many players?', { selector: '.rules-chat-bubble' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Four to eight.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByText('How many players?', { selector: '.rules-chat-bubble' })).toHaveLength(1);
    // The failed attempt never reaches the history sent with the retry.
    const retryBody = sentBody(fetchMock, 1);
    expect(retryBody.history).toEqual([]);
    expect(retryBody.message).toBe('How many players?');
  });

  it('says to wait on a rate limit, without reporting it as a fault', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 429 } as Response)),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many questions just now. Wait a minute, then try again.',
    );
    expect(vi.mocked(Sentry.captureMessage)).not.toHaveBeenCalled();
  });

  it('says the assistant is resting for the day when the daily cap answers, by the box and not as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(refusal(429, 'DAILY_LIMIT', 'Daily cap.'))),
    );
    setup();
    openPanel();
    send('How many players?');

    await waitFor(() =>
      expect(statusRegion()).toHaveTextContent('The assistant is resting for today. The rulebook below still works.'),
    );
    expect(statusRegion().firstElementChild).toHaveClass('notice-info');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Retrying today won't help: no Retry; question returns, Send
    // remains.
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many players?');
    expect(screen.queryByText('How many players?', { selector: '.rules-chat-bubble' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    expect(vi.mocked(Sentry.captureMessage)).not.toHaveBeenCalled();
  });

  it('keeps the per-minute notice for a 429 whose code is not the daily cap', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(refusal(429, 'RATE_LIMITED', 'Too many requests. Please slow down.'))),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many questions just now. Wait a minute, then try again.',
    );
  });

  it('removes a half-streamed answer when the stream fails', async () => {
    const encoder = new TextEncoder();
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () =>
                calls++ === 0
                  ? Promise.resolve({ done: false, value: encoder.encode(sse('Partial ans')) })
                  : Promise.reject(new Error('connection reset')),
            }),
          },
        } as unknown as Response),
      ),
    );
    setup();
    openPanel();
    send('How many players?');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Partial ans')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many players?');
  });

  it('gives up on a request that never answers', async () => {
    vi.useFakeTimers();
    try {
      // A fetch that only settles when aborted, as a real one does.
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise<Response>((_, reject) => {
              init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
            }),
        ),
      );
      setup();
      openPanel();
      send('How many players?');
      expect(screen.getByText('Thinking...')).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(50_000);
      });

      expect(screen.getByRole('alert')).toHaveTextContent('That took too long to answer. Please try again.');
      expect(screen.queryByText('Thinking...')).not.toBeInTheDocument();
      expect(screen.getByPlaceholderText('Ask a question')).toBeEnabled();
      expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledWith(
        'rules chat request timed out',
        expect.objectContaining({ level: 'warning', tags: { slug: 'cranium' } }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps waiting while the answer is still streaming in', async () => {
    vi.useFakeTimers();
    try {
      const encoder = new TextEncoder();
      const chunks = ['One, ', 'two, ', 'three.'];
      let i = 0;
      // Each chunk arrives 20s after the last: slow, but never 30s quiet.
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            body: {
              getReader: () => ({
                read: () =>
                  new Promise((resolve) => {
                    setTimeout(
                      () =>
                        resolve(
                          i < chunks.length
                            ? { done: false, value: encoder.encode(sse(chunks[i++])) }
                            : { done: true, value: undefined },
                        ),
                      20_000,
                    );
                  }),
              }),
            },
          } as unknown as Response),
        ),
      );
      setup();
      openPanel();
      send('Count?');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(80_000);
      });
      expect(screen.getByText('One, two, three.')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands focus back after a failure even when the frame comes before the re-render', async () => {
    frameAtOnce();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    setup();
    openPanel();
    send('How many players?');
    await screen.findByRole('alert');
    await waitFor(() => expect(screen.getByPlaceholderText('Ask a question')).toHaveFocus());
  });

  it('hands focus back to the box after a failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    setup();
    openPanel();
    send('How many players?');
    await screen.findByRole('alert');
    await waitFor(() => expect(screen.getByPlaceholderText('Ask a question')).toHaveFocus());
  });

  it('hands focus back without scrolling, and not when it has gone elsewhere meanwhile', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    // Focus returns a frame after the answer; test-run frames make
    // unmoved focus certain.
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    const runFrames = async () => {
      await waitFor(() => expect(frames).toHaveLength(1));
      act(() => {
        for (const cb of frames.splice(0)) cb(0);
      });
    };
    let fail = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            fail = () => resolve({ ok: false, status: 500 } as Response);
          }),
      ),
    );
    render(
      <>
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel slug="cranium" gameName="Cranium" />
        </RulesChatProvider>
        <button type="button">Elsewhere</button>
      </>,
    );
    openPanel();
    send('How many players?');
    // Someone moves on (a citation they tapped puts focus on its page).
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    await act(() => Promise.resolve(fail()));
    await screen.findByRole('alert');
    await runFrames();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();

    // A browser blurs the disabled box, so a failure puts focus back there.
    send('How many players?');
    screen.getByRole('button', { name: 'Elsewhere' }).blur();
    expect(document.activeElement).toBe(document.body);
    await act(() => Promise.resolve(fail()));
    await runFrames();
    expect(screen.getByPlaceholderText('Ask a question')).toHaveFocus();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });

    // Focus still in the panel counts as not having moved on.
    screen.getByPlaceholderText('Ask a question').focus();
    focus.mockClear();
    send('How many players?');
    await act(() => Promise.resolve(fail()));
    await runFrames();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('cancels a request quietly when the page goes away', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        signal = init.signal!;
        return new Promise<Response>((_, reject) => {
          signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      }),
    );
    const { unmount } = render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="cranium" gameName="Cranium" />
      </RulesChatProvider>,
    );
    openPanel();
    send('How many players?');
    unmount();
    expect(signal?.aborted).toBe(true);
    // Let the rejected request run its course before looking for a report.
    await act(async () => {});
    expect(vi.mocked(Sentry.captureMessage)).not.toHaveBeenCalled();
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
  });
});

describe("RulesChat when the assistant can't answer", () => {
  const OFFLINE = "You're offline — the assistant needs a connection.";
  const STILL_WORKS = ' The rulebook below still works.';

  /** Says the browser is online or not, and tells the page, as the browser does. */
  function goOnline(online: boolean) {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
    act(() => {
      window.dispatchEvent(new Event(online ? 'online' : 'offline'));
    });
  }

  type Rulebook = { rulebookFailed?: boolean; rulebookSaved?: boolean | 'asking' };
  const panel = (rulebook: Rulebook) => (
    <RulesChatProvider>
      <RulesChatToggle />
      <RulesChatPanel slug="uno" gameName="UNO" starters={['How do you win?']} {...rulebook} />
    </RulesChatProvider>
  );

  function withStarters(rulebook: Rulebook = {}) {
    const view = render(panel(rulebook));
    openPanel();
    return { rerender: (next: Rulebook) => view.rerender(panel(next)) };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps an empty live region by the box until there is something to say', () => {
    setup();
    openPanel();
    expect(statusRegion()).toHaveAttribute('aria-live', 'polite');
    expect(statusRegion()).toBeEmptyDOMElement();
  });

  it('says so offline, and turns off Send and the starters with the reason', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    withStarters();

    expect(statusRegion()).toHaveTextContent(OFFLINE);
    // Said once, by the region: the notice in it is no live region of its own.
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(statusRegion().firstElementChild).toHaveClass('notice', 'notice-info');
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'How many cards?' } });
    const sendButton = screen.getByRole('button', { name: 'Send' });
    expect(sendButton).toBeDisabled();
    expect(sendButton).toHaveAccessibleDescription(OFFLINE);
    const starter = screen.getByRole('button', { name: 'How do you win?' });
    expect(starter).toBeDisabled();
    expect(starter).toHaveAccessibleDescription(OFFLINE);
    // Enter in the box sends nothing either.
    fireEvent.submit(sendButton.closest('form')!);
    expect(fetchMock).not.toHaveBeenCalled();
    // The question typed stays for later; nothing to retry.
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many cards?');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('points to the rulebook offline only when it is saved on this device', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { rerender } = withStarters({ rulebookSaved: true });
    expect(statusRegion()).toHaveTextContent(new RegExp(`^${OFFLINE}${STILL_WORKS}$`));
    expect(screen.getByRole('button', { name: 'How do you win?' })).toHaveAccessibleDescription(OFFLINE + STILL_WORKS);
    // One opened online but not saved can't draw the pages it hasn't fetched.
    rerender({ rulebookSaved: false });
    expect(statusRegion()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
    // Nor one that can't be shown at all, saved or not.
    rerender({ rulebookSaved: true, rulebookFailed: true });
    expect(statusRegion()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
  });

  it('holds a notice about to appear while the page asks whether the rulebook is saved, then says it whole', () => {
    const { rerender } = withStarters({ rulebookSaved: false });
    goOnline(false);
    // The page asks again as the browser goes offline.
    rerender({ rulebookSaved: 'asking' });
    expect(statusRegion()).toBeEmptyDOMElement();
    // Send is off meanwhile all the same.
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    rerender({ rulebookSaved: true });
    expect(statusRegion()).toHaveTextContent(new RegExp(`^${OFFLINE}${STILL_WORKS}$`));
  });

  it('keeps a no-network notice already up as it was while the page asks', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const { rerender } = withStarters({ rulebookSaved: false });
    fireEvent.click(screen.getByRole('button', { name: 'How do you win?' }));
    const said = () => statusRegion().querySelector('.notice-text');
    await waitFor(() => expect(said()).toHaveTextContent(new RegExp(`^${OFFLINE}$`)));
    goOnline(false);
    rerender({ rulebookSaved: 'asking' });
    expect(said()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
  });

  it('keeps pointing to the rulebook at the cap while the page asks whether it is saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(refusal(429, 'DAILY_LIMIT'))),
    );
    withStarters({ rulebookSaved: 'asking' });
    fireEvent.click(screen.getByRole('button', { name: 'How do you win?' }));
    await waitFor(() => expect(statusRegion()).toHaveTextContent('The assistant is resting for today.' + STILL_WORKS));
  });

  it('follows the browser offline and back online', () => {
    withStarters();
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'How many cards?' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();

    goOnline(false);
    expect(statusRegion()).toHaveTextContent(OFFLINE);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'How do you win?' })).toBeDisabled();

    goOnline(true);
    expect(statusRegion()).toBeEmptyDOMElement();
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Send' })).not.toHaveAccessibleDescription();
    expect(screen.getByRole('button', { name: 'How do you win?' })).toBeEnabled();
  });

  it('moves focus to the box from a button that going offline turns off', () => {
    withStarters();
    const box = screen.getByPlaceholderText('Ask a question');
    fireEvent.change(box, { target: { value: 'How many cards?' } });
    screen.getByRole('button', { name: 'Send' }).focus();
    goOnline(false);
    expect(box).toHaveFocus();

    goOnline(true);
    screen.getByRole('button', { name: 'How do you win?' }).focus();
    goOnline(false);
    expect(box).toHaveFocus();
  });

  it('leaves focus alone when it is elsewhere', () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        {panel({})}
      </>,
    );
    openPanel();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    elsewhere.focus();
    goOnline(false);
    expect(elsewhere).toHaveFocus();
    // Nor from the box itself, which stays on.
    goOnline(true);
    const box = screen.getByPlaceholderText('Ask a question');
    box.focus();
    goOnline(false);
    expect(box).toHaveFocus();
  });

  it('says the same when a request finds no network though the browser says it has one, with Retry', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(streamResponse(['Seven cards each.']));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    send('How many cards?');

    await waitFor(() => expect(statusRegion()).toHaveTextContent(OFFLINE));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many cards?');
    // The visitor's connection, not a fault of ours.
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
    // A captive Wi-Fi still says online, so Send stays.
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();

    // Asked as typed, less the spaces around it.
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), {
      target: { value: ' How many cards? ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Seven cards each.')).toBeInTheDocument();
    expect(sentBody(fetchMock, 1).message).toBe('How many cards?');
    expect(statusRegion()).toBeEmptyDOMElement();
    expect(screen.getAllByText('How many cards?', { selector: '.rules-chat-bubble' })).toHaveLength(1);
  });

  it('offers the no-network Retry for a question, not for spaces', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')));
    setup();
    openPanel();
    send('How many cards?');
    await waitFor(() => expect(statusRegion()).toHaveTextContent(OFFLINE));
    expect(within(statusRegion()).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: '   ' } });
    expect(statusRegion()).toHaveTextContent(OFFLINE);
    expect(within(statusRegion()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('stops following the browser online and offline once it goes', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" />
      </RulesChatProvider>,
    );
    openPanel();
    const following = added.mock.calls.filter(([type]) => type === 'online' || type === 'offline');
    expect(following.length).toBeGreaterThan(0);
    unmount();
    // Every listener it set on the window for them is taken off again,
    // however many it uses.
    for (const [type, listener] of following) expect(removed).toHaveBeenCalledWith(type, listener);
  });

  it('offers Retry only with a question in the box to ask', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    setup();
    openPanel();
    send('How many cards?');
    await waitFor(() => expect(statusRegion()).toHaveTextContent(OFFLINE));
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: '  ' } });
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(statusRegion()).toHaveTextContent(OFFLINE);
  });

  it('drops the no-network notice once the browser is back online', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    setup();
    openPanel();
    send('How many cards?');
    await waitFor(() => expect(statusRegion()).toHaveTextContent(OFFLINE));

    // Gone offline, it says so without a Retry that can't work.
    goOnline(false);
    expect(statusRegion()).toHaveTextContent(OFFLINE);
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();

    goOnline(true);
    expect(statusRegion()).toBeEmptyDOMElement();
  });

  it("keeps the cap's notice when the browser comes back online", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(refusal(429, 'DAILY_LIMIT'))),
    );
    setup();
    openPanel();
    send('How many cards?');
    await waitFor(() => expect(statusRegion()).not.toBeEmptyDOMElement());
    goOnline(true);
    expect(statusRegion()).toHaveTextContent('The assistant is resting for today.');
  });

  it('counts a stream cut off before any of the answer came as no network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          body: { getReader: () => ({ read: () => Promise.reject(new TypeError('network error')) }) },
        } as unknown as Response),
      ),
    );
    setup();
    openPanel();
    send('How many cards?');

    await waitFor(() => expect(statusRegion()).toHaveTextContent(OFFLINE));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
  });

  it('counts one cut off partway through the answer as a broken answer', async () => {
    const encoder = new TextEncoder();
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          body: {
            getReader: () => ({
              read: () =>
                calls++ === 0
                  ? Promise.resolve({ done: false, value: encoder.encode(sse('Seven')) })
                  : Promise.reject(new TypeError('network error')),
            }),
          },
        } as unknown as Response),
      ),
    );
    setup();
    openPanel();
    send('How many cards?');

    expect(await screen.findByRole('alert')).toHaveTextContent('Sorry, something went wrong. Please try again.');
    expect(statusRegion()).toBeEmptyDOMElement();
  });

  it('puts any failure of the request down to the network once the browser says it is offline', async () => {
    let fail = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((_, reject) => {
            fail = () => reject(new Error('net::ERR_INTERNET_DISCONNECTED'));
          }),
      ),
    );
    setup();
    openPanel();
    send('How many cards?');
    goOnline(false);
    await act(() => Promise.resolve(fail()));

    expect(statusRegion()).toHaveTextContent(OFFLINE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask a question')).toHaveValue('How many cards?');
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
  });

  it("turns off an error's Retry while offline, and says why", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    setup();
    openPanel();
    send('How many cards?');
    await screen.findByRole('alert');
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry).toBeEnabled();
    expect(retry).not.toHaveAccessibleDescription();
    goOnline(false);
    expect(retry).toBeDisabled();
    expect(retry).toHaveAccessibleDescription(OFFLINE);
    // One notice by the box; the error stays where it was said.
    expect(statusRegion().children).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Sorry, something went wrong.');
  });

  it("doesn't point to the rulebook when it can't be shown either", () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    withStarters({ rulebookFailed: true });
    expect(statusRegion()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
  });
  it('hands focus to the box without scrolling, and touches no focus it need not', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    withStarters();
    const box = screen.getByPlaceholderText('Ask a question');
    fireEvent.change(box, { target: { value: 'How many cards?' } });
    screen.getByRole('button', { name: 'Send' }).focus();
    focus.mockClear();
    goOnline(false);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(box).toHaveFocus();

    // Going back online, and offline again, with focus already in the box, moves nothing.
    focus.mockClear();
    goOnline(true);
    goOnline(false);
    goOnline(true);
    expect(focus).not.toHaveBeenCalled();
  });

  it('moves no focus when a question is out and the box, switched off while it waits, has it', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    withStarters();
    const box = screen.getByPlaceholderText('Ask a question');
    box.focus();
    send('How many cards?');
    expect(box).toHaveAttribute('readonly');
    focus.mockClear();
    goOnline(false);
    expect(focus).not.toHaveBeenCalled();
  });

  it('goes offline without a panel open, whatever button was left focused outside it', () => {
    const view = render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" />
        <button type="button" data-testid="outside">
          Outside
        </button>
      </RulesChatProvider>,
    );
    const outside = screen.getByTestId('outside');
    outside.focus();
    // Switched off with focus still on it, as a button that goes off under a click is.
    (outside as HTMLButtonElement).disabled = true;
    expect(document.activeElement).toBe(outside);
    expect(() => goOnline(false)).not.toThrow();
    view.unmount();
  });
});

/** A test-driven reply whose read ends on abort, like a real stream. */
function liveStream(signal: AbortSignal) {
  const encoder = new TextEncoder();
  let waiting: { resolve: (r: ReadableStreamReadResult<Uint8Array>) => void; reject: (e: unknown) => void } | null =
    null;
  const queue: (Uint8Array | null)[] = [];
  const pump = () => {
    if (!waiting || queue.length === 0) return;
    const next = queue.shift()!;
    const { resolve } = waiting;
    waiting = null;
    resolve(next ? { done: false, value: next } : { done: true, value: undefined });
  };
  signal.addEventListener('abort', () => {
    waiting?.reject(new DOMException('Aborted', 'AbortError'));
    waiting = null;
  });
  const response = {
    ok: true,
    body: {
      getReader: () => ({
        read: () =>
          new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
            waiting = { resolve, reject };
            pump();
          }),
      }),
    },
  } as unknown as Response;
  return {
    response,
    chunk: (text: string) => {
      queue.push(encoder.encode(sse(text)));
      pump();
    },
    end: () => {
      queue.push(null);
      pump();
    },
  };
}

describe('RulesChat: what each condition guards', () => {
  const box = () => screen.getByPlaceholderText('Ask a question');

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('puts the visitor’s bubble on the right in blue and the assistant’s on the left in grey', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Seven.']))),
    );
    setup();
    openPanel();
    send('How many?');
    await screen.findByText('Seven.');
    const mine = screen.getByText('How many?').closest('.rules-chat-bubble')!;
    const theirs = screen.getByText('Seven.').closest('.rules-chat-bubble')!;
    expect(mine).toHaveClass('rounded-br-sm', 'bg-blue-fill', 'whitespace-pre-wrap', 'text-on-fill');
    expect(mine).not.toHaveClass('rounded-bl-sm', 'bg-bg2', 'text-text');
    expect(theirs).toHaveClass('rounded-bl-sm', 'bg-bg2', 'text-text');
    expect(theirs).not.toHaveClass('rounded-br-sm', 'bg-blue-fill', 'whitespace-pre-wrap', 'text-on-fill');
    expect(mine.parentElement).toHaveClass('justify-end');
    expect(mine.parentElement).not.toHaveClass('justify-start');
    expect(theirs.parentElement).toHaveClass('justify-start');
    expect(theirs.parentElement).not.toHaveClass('justify-end');
  });

  it('leaves a link’s title alone when the page says nothing of citations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['See [the FAQ](https://example.com/faq "Our FAQ").']))),
    );
    setup();
    openPanel();
    send('Where?');
    const faq = await screen.findByRole('link', { name: 'the FAQ' });
    expect(faq).toHaveAttribute('title', 'Our FAQ');
    expect(faq).not.toHaveAttribute('aria-label');
  });

  it('hands over a citation’s clause from the start of its paragraph, whatever it sits in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Roll **two dice ([p. 3](/rules/catan.pdf#page=3))** and go.']))),
    );
    const onCite = vi.fn(() => true);
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" isCitation={(href) => href.includes('#page=')} onCite={onCite} />
      </RulesChatProvider>,
    );
    openPanel();
    send('How do turns go?');
    fireEvent.click(await screen.findByRole('link', { name: 'p. 3' }));
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=3', 'Roll two dice');
  });

  describe('citation chips', () => {
    async function answerText(answer: string) {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(streamResponse([answer]))),
      );
      const citeLinks = (text: string) => text.replace(/\(p\. (\d)\)/g, '([p. $1](/rules/catan.pdf#page=$1))');
      render(
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel
            slug="catan"
            gameName="Catan"
            citeLinks={citeLinks}
            isCitation={(href) => href.includes('#page=')}
          />
        </RulesChatProvider>,
      );
      openPanel();
      send('How do turns go?');
      const chip = await screen.findByRole('link', { name: 'p. 3' });
      return chip.closest('.rules-chat-bubble') as HTMLElement;
    }

    it('drops the full stop closing a sentence, also at the very end of the answer, and only a full stop', async () => {
      const bubble = await answerText('Roll the dice (p. 3). Then trade, (p. 4), and build (p. 5).');
      expect(bubble.textContent.replace(/p\. \d/g, '')).not.toContain('.');
    });

    it('keeps a comma or a decimal point after the chips', async () => {
      const bubble = await answerText('Roll (p. 3), then 2.5 turns (p. 4).5 more');
      expect(bubble.textContent).toContain('p. 3');
      expect(bubble.textContent).toMatch(/p\. 3\s*,/);
      expect(bubble.textContent).toMatch(/p\. 4\s*\.5 more/);
    });

    it('puts no line break before chips that open the answer', async () => {
      const bubble = await answerText('(p. 3)');
      expect(bubble.querySelector('br')).toBeNull();
    });
  });

  it('reads a citation’s clause across a line break the answer made', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Roll the dice  \nthen move (p. 3).']))),
    );
    const citeLinks = (text: string) => text.replace(/\(p\. (\d)\)/g, '([p. $1](/rules/catan.pdf#page=$1))');
    const onCite = vi.fn(() => true);
    render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel
          slug="catan"
          gameName="Catan"
          citeLinks={citeLinks}
          isCitation={(href) => href.includes('#page=')}
          onCite={onCite}
        />
      </RulesChatProvider>,
    );
    openPanel();
    send('How do turns go?');
    fireEvent.click(await screen.findByRole('link', { name: 'p. 3' }));
    expect(onCite).toHaveBeenLastCalledWith('/rules/catan.pdf#page=3', 'Roll the dice then move');
  });

  it('hands on the tab an answer was asked on, though the page has moved to another since', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await held;
        return streamResponse(['Seven.']);
      }),
    );
    const onAnswer = vi.fn();
    const panel = (tab?: string) => (
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="catan" gameName="Catan" tab={tab} onAnswer={onAnswer} />
      </RulesChatProvider>
    );
    const view = render(panel('base'));
    openPanel();
    send('How many?');
    view.rerender(panel('expansion'));
    await act(() => Promise.resolve(release()));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('Seven.', 'base'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('asks nothing of an empty box, spaces, or while a question is out, and takes the form’s own submit', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    const form = box().closest('form')!;
    // fireEvent returns false when the submit's default was prevented.
    expect(fireEvent.submit(form)).toBe(false);
    fireEvent.change(box(), { target: { value: '   ' } });
    expect(fireEvent.submit(form)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    // Sent trimmed, and the box is cleared at once.
    fireEvent.change(box(), { target: { value: '  How many?  ' } });
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody(fetchMock, 0).message).toBe('How many?');
    expect(box()).toHaveValue('');

    // A second while the first is out is not sent.
    fireEvent.change(box(), { target: { value: 'And then?' } });
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/^(How many\?|And then\?)$/, { selector: '.rules-chat-bubble' })).toHaveLength(1);
  });

  it('retries the question as trimmed, and only when there is one', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce(streamResponse(['Seven.']));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    openPanel();
    send('How many?');
    await screen.findByRole('alert');
    fireEvent.change(box(), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
    fireEvent.change(box(), { target: { value: '  How many cards?  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Seven.')).toBeInTheDocument();
    expect(sentBody(fetchMock, 1).message).toBe('How many cards?');
  });

  it('reads an event with no data as an empty chunk, not a fault', async () => {
    const empty = new TextEncoder().encode('event: next\ndata: {"data":null}\n\n');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse([empty, 'Seven.']))),
    );
    setup();
    openPanel();
    send('How many?');
    expect(await screen.findByText('Seven.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
  });

  describe('the links an answer names', () => {
    const everywhere = () => [{ label: 'the tab', to: '/rules/x' }];

    it('go on a whole answer only: not the greeting, the visitor’s question, or one still coming in', async () => {
      let stream: ReturnType<typeof liveStream> | undefined;
      let asked = 0;
      let open = () => {};
      const opening = new Promise<void>((resolve) => {
        open = resolve;
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init: RequestInit) => {
          if (asked++ === 0) return streamResponse(['First.']);
          await opening;
          stream = liveStream(init.signal!);
          return stream.response;
        }),
      );
      render(
        <MemoryRouter>
          <RulesChatProvider>
            <RulesChatToggle />
            <RulesChatPanel slug="catan" gameName="Catan" linksFor={everywhere} />
          </RulesChatProvider>
        </MemoryRouter>,
      );
      openPanel();
      const linkIn = (text: string) => screen.getByText(text).closest('.rules-chat-bubble')!.querySelector('a');
      expect(linkIn('Hi! Ask me anything about the rules for Catan.')).toBeNull();

      send('One?');
      await screen.findByText('First.');
      expect(linkIn('One?')).toBeNull();
      expect(linkIn('First.')).not.toBeNull();

      // The second is still coming in: the first keeps its link, the new one has none yet.
      await waitFor(() => expect(box()).toBeEnabled());
      send('Two?');
      expect(await screen.findByText('Thinking...')).toBeInTheDocument();
      expect(linkIn('First.')).not.toBeNull();
      await act(() => Promise.resolve(open()));
      await waitFor(() => expect(stream).toBeDefined());
      await act(() => Promise.resolve(stream!.chunk('Second, in part')));
      await screen.findByText('Second, in part');
      expect(screen.queryByText('Thinking...')).not.toBeInTheDocument();
      expect(linkIn('Second, in part')).toBeNull();
      expect(linkIn('First.')).not.toBeNull();
      expect(linkIn('Two?')).toBeNull();

      await act(() => {
        stream!.chunk(' and whole.');
        stream!.end();

        return Promise.resolve();
      });
      await waitFor(() => expect(linkIn('Second, in part and whole.')).not.toBeNull());
    });
  });

  it('keeps the box and its form’s edge as the notice leaves them', () => {
    const form = () => box().closest('form')!;
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const panel = (saved: boolean | 'asking') => (
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" rulebookSaved={saved} />
      </RulesChatProvider>
    );
    const view = render(panel(true));
    openPanel();
    // Nothing to say: the form draws its own top edge.
    expect(form()).toHaveClass('border-t', 'border-border');
    // A notice above it draws the edge itself.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(statusRegion()).toHaveTextContent("You're offline");
    expect(form()).not.toHaveClass('border-t');
    expect(form()).not.toHaveClass('border-border');
    // The notice held back while the page asks has no strip yet: the form keeps its edge.
    view.rerender(panel('asking'));
    expect(statusRegion()).toBeEmptyDOMElement();
    expect(form()).toHaveClass('border-t', 'border-border');
  });

  describe('when the box is handed back', () => {
    /** Frames asked for, run by the test. */
    function frames() {
      const asked: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => asked.push(cb));
      return asked;
    }

    it('asks for a frame after a failure, a refusal or a starter, and not after an answer to the box', async () => {
      const asked = frames();
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({ ok: false, status: 500 })
          .mockResolvedValueOnce(streamResponse(['Seven.']))
          .mockResolvedValueOnce(refusal(429, 'DAILY_LIMIT'))
          .mockResolvedValueOnce(streamResponse(['Eight.'])),
      );
      render(
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel slug="uno" gameName="UNO" starters={['How do you win?']} />
        </RulesChatProvider>,
      );
      openPanel();
      // A starter: its button goes with focus, so the box gets it back.
      fireEvent.click(screen.getByRole('button', { name: 'How do you win?' }));
      await screen.findByRole('alert');
      await waitFor(() => expect(asked).toHaveLength(1));

      // Retried from the box, and answered: no frame, though the last attempt failed.
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await screen.findByText('Seven.');
      await waitFor(() => expect(box()).toBeEnabled());
      expect(asked).toHaveLength(1);

      // Refused for the day: back to the box too.
      send('Again?');
      await waitFor(() => expect(statusRegion()).toHaveTextContent('resting'));
      await waitFor(() => expect(asked).toHaveLength(2));
    });
  });

  describe('when a reply stalls', () => {
    it('gives up only after a quiet of its own, however long the answer takes in all', async () => {
      vi.useFakeTimers();
      let stream: ReturnType<typeof liveStream> | undefined;
      let signal: AbortSignal | undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init: RequestInit) => {
          signal = init.signal!;
          stream = liveStream(signal);
          return Promise.resolve(stream.response);
        }),
      );
      setup();
      openPanel();
      send('Count?');
      const pass = (ms: number) =>
        act(async () => {
          await vi.advanceTimersByTimeAsync(ms);
        });
      await pass(0);
      await act(() => Promise.resolve(stream!.chunk('One, ')));
      await pass(20_000);
      await act(() => Promise.resolve(stream!.chunk('two, ')));
      await pass(20_000);
      // Forty seconds in, but only twenty quiet.
      expect(signal!.aborted).toBe(false);
      await pass(9_000);
      expect(signal!.aborted).toBe(false);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await act(() => {
        stream!.chunk('three.');
        stream!.end();

        return Promise.resolve();
      });
      await pass(0);
      expect(screen.getByText('One, two, three.')).toBeInTheDocument();
      // Done: nothing is left to give up on.
      await pass(60_000);
      expect(signal!.aborted).toBe(false);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('gives up fifty seconds after the last chunk', async () => {
      vi.useFakeTimers();
      let stream: ReturnType<typeof liveStream> | undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init: RequestInit) => {
          stream = liveStream(init.signal!);
          return Promise.resolve(stream.response);
        }),
      );
      setup();
      openPanel();
      send('Count?');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(() => Promise.resolve(stream!.chunk('One, ')));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(49_999);
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(screen.getByRole('alert')).toHaveTextContent('That took too long to answer.');
      expect(screen.queryByText('One,')).not.toBeInTheDocument();
    });
  });

  it('lets the frame find the panel gone without a fault', async () => {
    const asked: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => asked.push(cb));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response)),
    );
    render(
      <>
        <RulesChatProvider>
          <RulesChatToggle />
          <RulesChatPanel slug="uno" gameName="UNO" />
        </RulesChatProvider>
        <button type="button">Elsewhere</button>
      </>,
    );
    openPanel();
    send('How many?');
    await waitFor(() => expect(asked).toHaveLength(1));
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    // The panel is closed before the frame comes.
    fireEvent.click(screen.getByRole('button', { name: 'Close Ask AI' }));
    expect(() => act(() => asked[0](0))).not.toThrow();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('leaves a finished request alone when the page goes away, and keeps Send off for spaces', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        signal = init.signal!;
        return Promise.resolve(streamResponse(['Seven.']));
      }),
    );
    const { unmount } = render(
      <RulesChatProvider>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" />
      </RulesChatProvider>,
    );
    openPanel();
    fireEvent.change(box(), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    send('How many?');
    await screen.findByText('Seven.');
    await waitFor(() => expect(box()).toBeEnabled());
    unmount();
    expect(signal!.aborted).toBe(false);
  });

  it('is shut, with a toggle that does nothing, when there is no provider to open it', () => {
    const { container } = render(
      <>
        <RulesChatToggle />
        <RulesChatPanel slug="uno" gameName="UNO" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    expect(container.querySelector('.rules-chat-panel')).toBeNull();
  });

  it('scrolls the messages to the newest as they come', async () => {
    const top = vi.spyOn(Element.prototype, 'scrollTop', 'set');
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(480);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Seven.']))),
    );
    setup();
    openPanel();
    top.mockClear();
    send('How many?');
    await screen.findByText('Seven.');
    expect(top).toHaveBeenCalledWith(480);
  });
});
