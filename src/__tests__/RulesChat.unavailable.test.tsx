// RulesChat when the assistant can't answer (split from RulesChat.test.tsx).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import * as Sentry from '../client/sentry';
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

function frameAtOnce() {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
}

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

describe('RulesChat', () => {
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
