// What each of RulesChat's conditions guards (split from RulesChat.test.tsx).
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import * as Sentry from '../client/sentry';
import { MemoryRouter } from 'react-router';
import RulesChatProvider, { AskAiPill as RulesChatToggle, RulesChatPanel } from '../components/RulesChat';
import { press } from './helpers/buttons';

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

  // The first render in a file compiles the code it draws, which no one test should be timed with.
  beforeAll(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(streamResponse(['Seven.']))),
    );
    setup();
    openPanel();
    send('How many?');
    await screen.findByText('Seven.');
    cleanup();
    vi.unstubAllGlobals();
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
