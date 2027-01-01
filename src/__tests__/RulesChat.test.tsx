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
import { present } from '../../shared/must.ts';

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
  it('greets with the game’s name', () => {
    setup();
    openPanel();
    expect(screen.getByText('Hi! Ask me anything about the rules for Cranium.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ask AI' })).toBeInTheDocument();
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

  it('takes the Ask AI pill away while the chat is open, and focuses it again once it is back', () => {
    const chat = (open: boolean) => (
      <RulesChatProvider isOpen={open} toggle={() => {}}>
        <RulesChatToggle />
      </RulesChatProvider>
    );
    const { rerender } = render(chat(false));
    expect(screen.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    rerender(chat(true));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    rerender(chat(false));
    expect(screen.getByRole('button', { name: 'Ask AI' })).toHaveFocus();
  });

  it('is no sheet of its own, and stays when a citation is taken', async () => {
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
      expect(statusRegion()).toHaveTextContent('The assistant is resting for today. The rulebook still works.'),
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

  /** An answer asked for and shown, its "(p. 2, 3)" citations linked, with the spy its chips call. */
  async function cited(answer: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse([answer]))),
    );
    const link = (page: string) => `[p. ${page}](/rules/catan.pdf#page=${page})`;
    const citeLinks = (text: string) =>
      text.replace(/\(p\. ([\d, ]+)\)/g, (_, pages: string) => `(${pages.split(', ').map(link).join(', ')})`);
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
    await screen.findAllByRole('link', { name: 'p. 3' });
    return onCite;
  }
  const page3 = '/rules/catan.pdf#page=3';

  it('shows one chip for a page a point cites twice, which marks the words of both', async () => {
    const onCite = await cited('- Roll two dice (p. 3). Move your piece (p. 3).\n- Pass the turn (p. 3).');
    // One chip for each point: never one for both.
    const [first, second] = screen.getAllByRole('link', { name: 'p. 3' });
    expect(screen.getAllByRole('link', { name: 'p. 3' })).toHaveLength(2);
    // The first sentence runs on as it was where its chip went, with no chip or space left behind.
    const point = present(first.closest('li'));
    expect(within(point).getAllByRole('link')).toHaveLength(1);
    expect(point).toHaveTextContent('Roll two dicep. 3. Move your piece');
    fireEvent.click(first);
    expect(onCite).toHaveBeenLastCalledWith(page3, 'Roll two dice', 'Move your piece');
    fireEvent.click(second);
    expect(onCite).toHaveBeenLastCalledWith(page3, 'Pass the turn');
  });

  it('gathers the words of a citation set in bold, and none from a point nested under this one', async () => {
    const onCite = await cited(
      '- **Roll two dice (p. 3).** Move your piece (p. 3).\n- Take a card (p. 3).\n  - Keep it hidden (p. 3).',
    );
    const [bold, outer] = screen.getAllByRole('link', { name: 'p. 3' });
    fireEvent.click(bold);
    expect(onCite).toHaveBeenLastCalledWith(page3, 'Roll two dice', 'Move your piece');
    fireEvent.click(outer);
    expect(onCite).toHaveBeenLastCalledWith(page3, 'Take a card');
  });

  it('passes no empty words for a page named second in a citation', async () => {
    const onCite = await cited('Roll two dice (p. 2, 3). Move your piece (p. 3).');
    fireEvent.click(screen.getByRole('link', { name: 'p. 3' }));
    expect(onCite).toHaveBeenLastCalledWith(page3, 'Move your piece');
  });
});
