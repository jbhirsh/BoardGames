import { useState, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, createContext, useContext } from 'react';
import type { ComponentProps, FormEvent, MouseEvent, ReactNode } from 'react';
import * as Sentry from '../client/sentry';
import { Link } from 'react-router';
import Markdown, { type Components } from 'react-markdown';
import { AiRulesIcon } from './Icons';
import Notice from './Notice';
import { citingClause } from '../utils/citeMatch';
import { useOnline } from '../hooks/useOnline';
import { errorCode, openStream, readEvents } from '../client/graphql';
import { AskRulesDocument, type AskRulesSubscription } from '../gql/graphql';
import { fieldClass, fieldRowClass, panelClass, checkClass } from './chatClasses';
import { tapTargetClass } from './sharedClasses';
import SheetFrame, { SheetClose } from './SheetFrame';
import { useIsPhone } from '../hooks/useIsPhone';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  /** A failed request's notice; never sent back as history. */
  error?: boolean;
  /**
   * For an answer, the tab it was asked on: its links are read against
   * what was sent then, not the tab on screen now.
   */
  tab?: string;
}

// Give up when the reply hasn't started, or has stalled, for this long. It
// starts only once the model has done its thinking, so this outlasts the
// time the server gives the model (MODEL_BUDGET_MS, api/_resolvers/chat.ts):
// giving up sooner would drop an answer that is still coming, and paid for.
const STALL_MS = 50_000;

// The most earlier messages sent with a question (the last three
// exchanges), as context for a follow-up. The API (api/_resolvers/chat.ts)
// refuses more than its MAX_HISTORY, and a test keeps this within it.
export const HISTORY_SENT = 6;

const FAILED = 'Sorry, something went wrong. Please try again.';
const RATE_LIMITED = 'Too many questions just now. Wait a minute, then try again.';
const TIMED_OUT = 'That took too long to answer. Please try again.';

/**
 * Why the assistant can't answer at all just now, as against a question
 * that failed: no network (the browser says so, or a request found none),
 * or the site's daily cap (api/_resolvers/chat.ts). Said by the box, not in the
 * conversation, and nothing to report.
 */
type Unavailable = 'offline' | 'resting';

const UNAVAILABLE: Record<Unavailable, string> = {
  offline: "You're offline — the assistant needs a connection.",
  resting: 'The assistant is resting for today.',
};
// What still works: at the cap, the rulebook, unless it can't be shown
// either; offline, only a rulebook saved on this device, since one opened
// online but not saved can't draw the pages it hasn't fetched.
const STILL_WORKS = ' The rulebook below still works.';

interface RulesChatContext {
  isOpen: boolean;
  toggle: () => void;
}

const ChatContext = createContext<RulesChatContext>({ isOpen: false, toggle: () => {} });

/**
 * The Ask AI pill (#624): floats in the page column, bottom right, while the
 * chat is closed (the chat has its own ✕). Inside the column, not the window's
 * edge, so on a wide screen it stays by the content.
 */
export function AskAiPill() {
  const { isOpen, toggle } = useContext(ChatContext);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // The chat's own close button goes away with it: focus comes back to the pill that opened it.
  useEffect(() => {
    if (wasOpen.current && !isOpen && (!document.activeElement || document.activeElement === document.body)) {
      button.current!.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);
  if (isOpen) return null;
  return (
    <button
      ref={button}
      type="button"
      aria-expanded="false"
      onClick={toggle}
      className="fixed right-4 bottom-8.5 z-50 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-blue-tint/40 bg-blue-fill px-5 text-[14px] font-semibold text-on-fill shadow-(--shadow-md) [transition:background_0.15s] hover:bg-blue-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue sm:right-[max(24px,calc((100vw-960px)/2+48px))] sm:bottom-6"
    >
      <AiRulesIcon size={16} />
      Ask AI
    </button>
  );
}

/**
 * A tab an answer points to: what it is called and where it opens. It opens
 * the way the tab strip does, in place in history, with the router `state`
 * the page was reached with (see BackLink).
 */
export interface RulebookLink {
  label: string;
  to: string;
  state?: unknown;
}

// The panel's link handlers, for its answers' links. A context rather than
// a components map built per render: a new component each render would
// mount every link afresh, losing focus on one mid-answer.
const CitationContext = createContext<{
  isCitation: (href: string) => boolean;
  onCite?: (href: string, quote: string) => boolean;
}>({
  isCitation: () => false,
});
const NO_CITATIONS = () => false;

/** The answer's text before a link, in the paragraph or list item that holds it. */
function textBefore(link: HTMLElement): string {
  const range = document.createRange();
  range.setStart(link.closest('p, li') ?? link.parentElement!, 0);
  range.setEndBefore(link);
  // Another citation's chip reads as the parenthesis it was, which ends the words before it.
  const words = range.cloneContents();
  for (const chip of words.querySelectorAll('a[data-cite]')) chip.replaceWith(`(${chip.textContent})`);
  // The line the chips sit on is a break, not the end of the sentence before it.
  for (const br of words.querySelectorAll('br')) {
    const after = br.nextSibling!;
    after.textContent = after.textContent!.replaceAll('\n', ' ');
  }
  return words.textContent;
}

/**
 * An answer's link, which opens in a tab of its own, so the chat stays
 * where it was. Most are page citations, opening a rulebook PDF at the page,
 * unless the page takes one (onCite returns true), given the words of the
 * answer the citation closes, so it can mark them on the page. A link opened in a new
 * tab on purpose (a modifier key, a middle click) is left to the browser.
 * A citation's title, if it has one, is its accessible name: "p. 11, Base
 * game" says which rulebook where "p. 11" alone doesn't. Any other link the
 * answer holds keeps its title as a title, and is never taken.
 */
function AnswerLink({ href, title, children }: ComponentProps<'a'>) {
  const { isCitation, onCite } = useContext(CitationContext);
  const cite = href !== undefined && isCitation(href);
  function click(e: MouseEvent<HTMLAnchorElement>) {
    if (!cite || !onCite || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (onCite(href, citingClause(textBefore(e.currentTarget)))) e.preventDefault();
  }
  return (
    <a
      href={href}
      title={cite ? undefined : title}
      aria-label={cite ? title : undefined}
      className={cite ? citationChipClass : undefined}
      data-cite={cite ? '' : undefined}
      target="_blank"
      rel="noopener noreferrer"
      onClick={click}
    >
      {children}
    </a>
  );
}

/** A page citation in an answer: the page chip the cards use, after the words it closes. */
const citationChipClass = `mx-0.5 my-1 inline-flex h-6 items-center rounded-control bg-blue-bg px-2.5 align-middle text-[12px] font-semibold text-blue no-underline! [word-spacing:-0.2em] ${tapTargetClass}`;

/**
 * An answer's citation links drawn as chips: the parentheses `linkCitations`
 * left round them go, and the full stop after them: the chips sit on a line of
 * their own under the sentence they close.
 */
function chipCitations(markdown: string): string {
  const link = /\[[^\]]+\]\([^()\s]+(?:\s+"[^"]*")?\)/y;
  const gap = /\s*(?:[,;&]|and)?\s*/y;
  let out = '';
  let from = 0;
  for (let open = markdown.indexOf('('); open !== -1; open = markdown.indexOf('(', from)) {
    const links: string[] = [];
    let at = open + 1;
    for (;;) {
      link.lastIndex = at;
      const found = link.exec(markdown);
      if (!found) break;
      links.push(found[0]);
      gap.lastIndex = link.lastIndex;
      gap.exec(markdown);
      at = gap.lastIndex;
    }
    if (links.length === 0 || markdown[at] !== ')') {
      out += markdown.slice(from, open + 1);
      from = open + 1;
      continue;
    }
    const before = markdown.slice(from, open).trimEnd();
    from = at + 1;
    if (markdown[from] === '.' && (from + 1 === markdown.length || /\s/.test(markdown[from + 1]!))) from += 1;
    out += `${before}  \n${links.join(' ')}`;
  }
  return out + markdown.slice(from);
}

const ANSWER_COMPONENTS: Components = { a: AnswerLink };

// A message's bubble: the visitor's in blue on the right, the assistant's
// in grey on the left, each with its near bottom corner squared. The
// assistant's answer is Markdown, its parts spaced here; its page citations
// are the site's link blue, underlined in running text.
const bubbleBaseClass =
  'rules-chat-bubble max-w-[80%] rounded-[14px] px-3.5 py-2.5 text-[14px] leading-normal wrap-break-word [&_:is(ol,ul)]:mt-1 [&_:is(ol,ul)]:mb-2 [&_:is(ol,ul)]:pl-5 [&_a]:text-blue [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded-[3px] [&_code]:bg-code-bg [&_code]:px-1 [&_code]:py-px [&_code]:font-[monospace] [&_code]:text-[14px] [&_li]:mb-0.5 [&_ol]:list-decimal [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:list-disc';

function bubbleClass(role: 'user' | 'assistant'): string {
  return `${bubbleBaseClass} ${role === 'user' ? 'rounded-br-sm bg-blue-fill whitespace-pre-wrap text-on-fill' : 'rounded-bl-sm bg-bg2 text-text'}`;
}

/**
 * `parts` names the extra rulebooks the assistant reads along with the game's
 * own, and `scope` says in words what it is reading. `linksFor` finds the
 * other tabs an answer names, so "that's in the 5–6 Player Extension" comes
 * with a way there. `citeLinks` turns the answer's page citations ("p. 5")
 * into links to that page, which `isCitation` tells from any other link the
 * answer holds, and `onCite`, given one of those and the words of the
 * answer it closes, shows the page in place and returns true, or returns
 * false to let it open the PDF. `starters` are
 * offered as one-tap questions until the first one is asked. `tab` names
 * the tab on screen; each answer keeps the one it was asked on and hands it
 * to `linksFor` and `citeLinks`, since the panel stays as tabs change.
 * `onAnswer` hears each answer once it has come in whole, with its tab.
 * `rulebookFailed` says the rulebook below can't be shown, so a notice that
 * the assistant can't answer doesn't point to it, and `rulebookSaved`
 * whether it is saved on this device, without which the offline notice
 * doesn't either: 'asking' while the page asks again, which holds back a
 * notice about to appear until it can be said whole.
 *
 * When the assistant can't answer at all (Unavailable), an info Notice on a
 * strip above the box says why, not a red error in the conversation. The
 * strip is the one live region for it, kept in the panel while empty, so
 * its Notice passes live={false}. Offline (useOnline), Send, the starters
 * and an error's Retry are off and described by it, and focus on one of
 * them moves to the box. A request that finds no network though the
 * browser says online (fetch or the stream's read rejecting with a
 * TypeError before any bytes) says the same, with Retry, unreported; any
 * other error, a TypeError of our own included, goes to Sentry. The daily
 * cap says the assistant is resting for today. Every other failure keeps
 * the red error and Retry (#198).
 */
export function RulesChatPanel({
  slug,
  gameName,
  parts = [],
  scope,
  tab,
  linksFor,
  citeLinks,
  isCitation = NO_CITATIONS,
  onCite,
  onAnswer,
  starters = [],
  rulebookFailed = false,
  rulebookSaved = false,
}: {
  slug: string;
  gameName: string;
  parts?: string[];
  scope?: string;
  tab?: string;
  linksFor?: (answer: string, tab?: string) => RulebookLink[];
  citeLinks?: (answer: string, tab?: string) => string;
  isCitation?: (href: string) => boolean;
  onCite?: (href: string, quote: string) => boolean;
  onAnswer?: (answer: string, tab?: string) => void;
  starters?: string[];
  rulebookFailed?: boolean;
  rulebookSaved?: boolean | 'asking';
}) {
  const { isOpen, toggle } = useContext(ChatContext);
  const phone = useIsPhone();
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'Hi! Ask me anything about the rules for ' + gameName + '.' },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // Set by the last question asked, cleared by the next.
  const [unavailable, setUnavailable] = useState<Unavailable | null>(null);
  // While the browser says it is offline nothing is sent, and the box says why.
  const online = useOnline();
  const shown = online ? unavailable : 'offline';
  const statusId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Asked for as an answer ends; done once the box is enabled again.
  const refocusRef = useRef(false);
  // Gone offline with Send, a starter or Retry in focus, which going offline
  // turns off, the person goes to the box, rather than left on a button
  // that does nothing (or, as the browser moves focus off it, nowhere).
  // Before paint, while focus is still on the button.
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (!online && at instanceof HTMLButtonElement && at.disabled && panelRef.current?.contains(at)) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [online]);
  // The request in flight, aborted if the page goes away under it.
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  // The input was disabled while waiting; put the person back in it, a frame
  // after the re-render that enables it (a frame asked for before that render
  // could run first and focus a disabled box), unless they have moved on
  // meanwhile (a citation tapped mid-answer put focus on its page). Without
  // scrolling, which would take them back up from wherever they are reading.
  useEffect(() => {
    if (isLoading || !refocusRef.current) return;
    refocusRef.current = false;
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (at === document.body || panelRef.current?.contains(at)) inputRef.current?.focus({ preventScroll: true });
    });
  }, [isLoading]);
  // Back online, a request that found no network may be sent again.
  useEffect(() => {
    const back = () => setUnavailable((u) => (u === 'offline' ? null : u));
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // The last answer, once it is whole: not the greeting, a notice, or one
  // still coming in.
  const last = messages[messages.length - 1];
  const answer = !isLoading && messages.length > 1 && last.role === 'assistant' && !last.error ? last : null;
  const answered = useEffectEvent((a: Message) => onAnswer?.(a.content, a.tab ?? tab));
  useEffect(() => {
    if (answer) answered(answer);
  }, [answer]);

  function handleSend(e: FormEvent) {
    e.preventDefault();
    void ask(input.trim());
  }

  /** `fromBox` is false for a starter, which leaves whatever was typed alone. */
  async function ask(userMsg: string, fromBox = true) {
    if (!userMsg || isLoading || !online) return;

    // A retry replaces the notice the last attempt left.
    const prior = messages.filter((m) => !m.error);
    setMessages([...prior, { role: 'user', content: userMsg }]);
    if (fromBox) setInput('');
    setUnavailable(null);
    setIsLoading(true);

    const history = prior
      .slice(1)
      .map((msg) => ({
        role: msg.role === 'assistant' ? ('MODEL' as const) : ('USER' as const),
        content: msg.content,
      }))
      .slice(-HISTORY_SENT);

    // Aborts when nothing arrives for STALL_MS: no headers, or a stream gone quiet.
    const controller = new AbortController();
    requestRef.current = controller;
    let timedOut = false;
    const giveUp = () => {
      timedOut = true;
      controller.abort();
    };
    let timer = setTimeout(giveUp, STALL_MS);
    const stillAlive = () => {
      clearTimeout(timer);
      timer = setTimeout(giveUp, STALL_MS);
    };

    // On any failure the question goes back in the box and the half answer,
    // if one started, comes out, so Retry or Send asks it again cleanly.
    let failed = false;
    const fail = (notice: string) => {
      setMessages([...prior, { role: 'assistant', content: notice, error: true }]);
      setInput((current) => current || userMsg);
      failed = true;
    };
    // The same, with the reason said by the box instead.
    const refuse = (why: Unavailable) => {
      setMessages(prior);
      setInput((current) => current || userMsg);
      setUnavailable(why);
      failed = true;
    };
    // Whether any of the answer has come in: a network lost before it did
    // is no network at all, one lost after it is a broken answer.
    let received = false;
    // Whether the request itself failed (fetch, or reading the stream), the
    // only failure the network can be blamed for: any other is a fault of
    // ours, and goes to Sentry.
    let lost = false;
    const network = <T,>(request: Promise<T>) =>
      request.catch((err: unknown) => {
        lost = true;
        throw err;
      });

    try {
      // The rules chat's subscription (Subscription.askRules) over
      // server-sent events: one text chunk per event. A refusal, or a
      // failure before the answer starts, comes back with its status.
      const response = await network(
        openStream(
          AskRulesDocument,
          { slug, message: userMsg, history, ...(parts.length > 0 ? { parts } : {}) },
          controller.signal,
        ),
      );

      if (!response.ok) {
        // A 429 is the rate limiter doing its job, not a fault to report.
        if (response.status === 429) {
          if ((await errorCode(response)) === 'DAILY_LIMIT') refuse('resting');
          else fail(RATE_LIMITED);
        } else {
          Sentry.captureMessage(`rules chat request failed: HTTP ${response.status}`, {
            level: 'error',
            tags: { slug },
          });
          fail(FAILED);
        }
        return;
      }

      const answers = readEvents<AskRulesSubscription>(response.body!.getReader());

      setMessages((prev) => [...prev, { role: 'assistant', content: '', tab }]);

      const append = (text: string) =>
        setMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = { ...last, content: last.content + text };
          return updated;
        });

      // Each event is a chunk of the answer (readEvents joins a character a
      // read cut in two). An error in the stream is a fault of ours.
      while (true) {
        const { done, value } = await network(answers.next());
        if (done) break;
        stillAlive();
        const [error] = value.errors;
        if (error) throw new Error(`rules chat stream error: ${error.code ?? error.message}`);
        received = true;
        append(value.data?.askRules ?? '');
      }
    } catch (err) {
      // Aborted by leaving the page: nobody is waiting for an answer.
      if (controller.signal.aborted && !timedOut) return;
      // fetch rejects with a TypeError when there is no network, as a
      // stream cut off does; offline, whatever the request met, that is why.
      if (lost && (!navigator.onLine || (!received && err instanceof TypeError))) {
        refuse('offline');
      } else if (timedOut) {
        Sentry.captureMessage('rules chat request timed out', { level: 'warning', tags: { slug } });
        fail(TIMED_OUT);
      } else {
        Sentry.captureException(err, { tags: { slug } });
        fail(FAILED);
      }
    } finally {
      clearTimeout(timer);
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted || timedOut) {
        // Back to the box after a failure, or when the starter they tapped
        // has gone with focus (the effect above).
        if (failed || !fromBox) refocusRef.current = true;
        setIsLoading(false);
      }
    }
  }

  if (!isOpen) return null;

  // Before the first question the panel shrinks to the greeting and starters.
  const fresh = messages.length === 1 && !isLoading;
  // Gone offline while the page asks whether the rulebook is saved: said
  // once that is known, not said and then added to. A no-network notice
  // already up keeps what it said meanwhile.
  const holding = shown === 'offline' && rulebookSaved === 'asking' && unavailable !== 'offline';
  const stillWorks = !rulebookFailed && (shown === 'resting' || rulebookSaved === true);
  // A phone's chat is a sheet over the page, so a link that goes to the rulebook closes it (the conversation stays for when it opens again).
  const stepAside = () => {
    if (phone) toggle();
  };
  const citeAndStep = (href: string, quote: string) => {
    const handled = onCite!(href, quote);
    if (handled) stepAside();
    return handled;
  };

  const header = (
    <div className="flex items-center justify-between gap-3 px-4 pt-3 sm:px-5">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold text-text">
        <span className="translate-y-[-0.5px] text-blue">
          <AiRulesIcon size={18} />
        </span>
        Ask AI
      </h2>
      <SheetClose label="Close Ask AI" onClick={toggle} />
    </div>
  );

  const body = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={`flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 sm:px-5 sm:pt-2 sm:pb-5 ${phone ? 'h-[min(360px,45svh)]' : ''}`}
        ref={messagesContainerRef}
      >
        {scope && (
          <p className="rules-chat-scope text-[14px] text-text2" aria-live="polite">
            {scope}
          </p>
        )}
        {messages.map((msg, i) => (
          // A notice gets its own key so it mounts fresh and its alert is announced.
          <div
            key={msg.error ? 'error' : i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.error ? (
              <div className={`${bubbleClass(msg.role)} flex flex-col items-start gap-2`}>
                <p role="alert">{msg.content}</p>
                <button
                  type="button"
                  className="cursor-pointer rounded-control border border-blue-tint/35 bg-surface px-3.5 py-1.5 text-[14px] font-semibold text-blue hover:not-disabled:bg-blue-bg disabled:cursor-default disabled:opacity-50"
                  onClick={() => void ask(input.trim())}
                  disabled={!input.trim() || !online}
                  aria-describedby={online ? undefined : statusId}
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className={bubbleClass(msg.role)}>
                {msg.role === 'assistant' ? (
                  <CitationContext.Provider value={{ isCitation, onCite: onCite && citeAndStep }}>
                    <Markdown components={ANSWER_COMPONENTS}>
                      {chipCitations(citeLinks?.(msg.content, msg.tab ?? tab) ?? msg.content)}
                    </Markdown>
                  </CitationContext.Provider>
                ) : (
                  msg.content
                )}
                {/* Once the answer is whole, so links don't come and go mid-stream. */}
                {msg.role === 'assistant' &&
                  i > 0 &&
                  !(isLoading && i === messages.length - 1) &&
                  linksFor?.(msg.content, msg.tab ?? tab).map((l) => (
                    <Link
                      key={l.to}
                      className="mt-2 inline-block font-semibold text-blue hover:underline [&+&]:ml-3"
                      to={l.to}
                      replace
                      state={l.state}
                      onClick={stepAside}
                    >
                      Open {l.label} <span aria-hidden="true">→</span>
                    </Link>
                  ))}
              </div>
            )}
          </div>
        ))}
        {fresh && starters.length > 0 && (
          <div className="flex flex-wrap gap-x-2 gap-y-3" role="group" aria-label="Try asking">
            {starters.map((q) => (
              <button
                key={q}
                type="button"
                className={`cursor-pointer rounded-[999px] border border-blue-tint/30 bg-surface px-3 py-1.75 text-left text-[14px] font-medium text-blue hover:not-disabled:bg-blue-bg disabled:cursor-not-allowed disabled:opacity-50 ${tapTargetClass}`}
                onClick={() => void ask(q, false)}
                disabled={!online}
                aria-describedby={online ? undefined : statusId}
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {isLoading && last.role !== 'assistant' && (
          <div className="flex justify-start">
            <div className={`${bubbleClass('assistant')} text-text3 italic`}>Thinking...</div>
          </div>
        )}
      </div>
      {/* In the panel while empty too, so what it comes to say is read out:
          the one live region for it, so its notice isn't one as well. */}
      {/* Why the assistant can't answer, on the box's own strip above it;
          empty, it takes no room but stays in the page, a live region. */}
      <div
        id={statusId}
        className="border-t border-border bg-bg px-4 pt-2.5 empty:border-t-0 empty:p-0 sm:px-5 sm:pt-3"
        aria-live="polite"
      >
        {shown && !holding && (
          <Notice
            tone="info"
            live={false}
            // Retry for a request that found no network while the browser
            // said it had one (a captive or dead Wi-Fi), which may come back
            // without telling it.
            action={
              shown === 'offline' && online && input.trim()
                ? { label: 'Retry', onClick: () => void ask(input.trim()) }
                : undefined
            }
          >
            {UNAVAILABLE[shown]}
            {stillWorks && STILL_WORKS}
          </Notice>
        )}
      </div>
      <form
        aria-label="Ask AI"
        className={`${fieldRowClass} px-4 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] sm:px-5 sm:py-3 ${shown && !holding ? '' : 'border-t border-border'}`}
        onSubmit={handleSend}
      >
        <input
          className={`${fieldClass} max-sm:min-h-11`}
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question"
          disabled={isLoading}
        />
        <button
          type="submit"
          className={checkClass}
          disabled={!input.trim() || isLoading || !online}
          aria-describedby={online ? undefined : statusId}
        >
          Send
        </button>
      </form>
    </div>
  );

  // A phone's chat is a sheet over the page; wider, a card beside the Rule Helper's, above the rulebook.
  if (phone)
    return (
      <SheetFrame title="Ask AI" icon={<AiRulesIcon size={18} />} quietTitle onClose={toggle}>
        <div ref={panelRef} className="rules-chat-panel -mx-5 -mb-5 flex flex-col">
          {body}
        </div>
      </SheetFrame>
    );
  return (
    <div
      ref={panelRef}
      role="region"
      aria-label="Ask AI"
      className={`${panelClass} h-[min(560px,70svh)] min-w-0 flex-[1_1_20rem] sm:mb-0 sm:h-auto sm:max-h-[max(560px,90svh)] sm:min-h-[min(560px,70svh)] sm:self-stretch`}
    >
      {header}
      {body}
    </div>
  );
}

/**
 * Holds the chat's open state, or, given `isOpen` and `toggle`, lets the page
 * own it, which keeps the chat and the setup card from being open together.
 */
export default function RulesChatProvider({
  children,
  isOpen,
  toggle,
}: {
  children: ReactNode;
  isOpen?: boolean;
  toggle?: () => void;
}) {
  const [own, setOwn] = useState(false);
  const value = { isOpen: isOpen ?? own, toggle: toggle ?? (() => setOwn((o) => !o)) };
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
