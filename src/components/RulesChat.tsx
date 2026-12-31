import { useState, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, createContext, useContext } from 'react';
import type { SubmitEvent, ReactNode } from 'react';
import { AiRulesIcon } from './Icons';
import { useOnline } from '../hooks/useOnline';
import { panelClass } from './chatClasses';
import SheetFrame, { SheetClose } from './SheetFrame';
import { useIsPhone } from '../hooks/useIsPhone';
import { must, present } from '../../shared/must.ts';
import { NO_CITATIONS } from './RulesChatAnswer';
import { plainWords } from './rulesChatText';
import { streamAnswer, type Outcome, type Unavailable } from './rulesChatStream';
import { ChatForm, ChatMessages, UnavailableNote, type Message, type RulebookLink } from './RulesChatParts';

export type { RulebookLink };

// The most earlier messages sent with a question (the last three
// exchanges), as context for a follow-up. The API (api/_resolvers/chat.ts)
// refuses more than its MAX_HISTORY, and a test keeps this within it.
export const HISTORY_SENT = 6;

interface RulesChatContext {
  isOpen: boolean;
  toggle: () => void;
}

const ChatContext = createContext<RulesChatContext>({ isOpen: false, toggle: () => {} });

/**
 * The Ask AI pill (#624): bottom right of the page column while chat is closed. In the column so it
 * stays by content on wide screens.
 */
export function AskAiPill() {
  const { isOpen, toggle } = useContext(ChatContext);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // The chat's own close button goes away with it: focus comes back to the pill that opened it.
  useEffect(() => {
    if (wasOpen.current && !isOpen && (!document.activeElement || document.activeElement === document.body)) {
      present(button.current).focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);
  if (isOpen) return null;
  return (
    <button
      ref={button}
      type="button"
      aria-expanded="false"
      data-ask-pill
      onClick={toggle}
      className="fixed right-4 bottom-8.5 z-50 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-blue-tint/40 bg-blue-fill px-5 text-[14px] font-semibold text-on-fill shadow-(--shadow-md) [--icon-cut:var(--color-blue-fill)] [transition:background_0.15s] hover:bg-blue-fill-hover hover:[--icon-cut:var(--color-blue-fill-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue sm:right-[max(24px,calc((100vw-960px)/2+48px))] sm:bottom-6"
    >
      <AiRulesIcon size={16} />
      Ask AI
    </button>
  );
}

/**
 * The chat panel: `parts` extra books, `scope` what's read, `linksFor` tab links, `citeLinks`,
 * `isCitation` and `onCite` citations. Answers keep their `tab`; `onAnswer` hears each.
 * `rulebookFailed` and `rulebookSaved` keep notices off unavailable books.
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
  // The last whole answer, read out once: the bubble fills a piece at a time, which would read in pieces.
  const [spoken, setSpoken] = useState('');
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
  // Asked for as an answer ends; done once the box takes typing again.
  const refocusRef = useRef(false);
  // Going offline disables a focused Send, starter or Retry, so focus moves to the box. Before
  // paint, while the button still has focus.
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (!online && at instanceof HTMLButtonElement && at.disabled && panelRef.current?.contains(at)) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [online]);
  // The request in flight, aborted if the page goes away under it.
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  // Refocus the input once the answer is in, unless the person moved on (a
  // citation). Without scrolling, keeping their reading place.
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
  const answer = !isLoading && messages.length > 1 && last?.role === 'assistant' && !last.error ? last : null;
  const answered = useEffectEvent((a: Message) => onAnswer?.(a.content, a.tab ?? tab));
  useEffect(() => {
    if (answer) answered(answer);
  }, [answer]);

  function handleSend(e: SubmitEvent) {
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
    setSpoken('');
    // Asking turns Send off and takes a starter or Retry away, which would drop focus out of the chat. The box takes it,
    // read-only first so no phone keyboard comes up.
    const at = document.activeElement;
    if (at instanceof HTMLButtonElement && panelRef.current?.contains(at)) {
      present(inputRef.current).readOnly = true;
      present(inputRef.current).focus({ preventScroll: true });
    }
    setIsLoading(true);

    const history = prior
      .slice(1)
      .map((msg) => ({
        role: msg.role === 'assistant' ? ('MODEL' as const) : ('USER' as const),
        content: msg.content,
      }))
      .slice(-HISTORY_SENT);

    const controller = new AbortController();
    requestRef.current = controller;
    const outcome = await streamAnswer({ slug, message: userMsg, history, parts }, controller, {
      onStart: () => setMessages((prev) => [...prev, { role: 'assistant', content: '', tab }]),
      onText: (text) =>
        setMessages((prev) => {
          const updated = [...prev];
          const last = must(updated[updated.length - 1]);
          updated[updated.length - 1] = { ...last, content: last.content + text };
          return updated;
        }),
    });
    if (requestRef.current === controller) requestRef.current = null;
    if (outcome.kind === 'left') return;
    settle(outcome, prior, userMsg);
    // Back to the box after a failure, or when the starter they tapped has gone with focus (the
    // effect above).
    if (outcome.kind !== 'answered' || !fromBox) refocusRef.current = true;
    setIsLoading(false);
  }

  /** On failure the question returns to the box and any half answer is removed, for a clean retry. */
  function settle(outcome: Exclude<Outcome, { kind: 'left' }>, prior: Message[], userMsg: string) {
    if (outcome.kind === 'answered') return setSpoken(`Assistant: ${plainWords(outcome.whole)}`);
    // The same, with the reason said by the box instead of a notice.
    if (outcome.kind === 'refused') {
      setMessages(prior);
      setUnavailable(outcome.why);
    } else {
      setMessages([...prior, { role: 'assistant', content: outcome.notice, error: true }]);
    }
    setInput((current) => current || userMsg);
  }

  if (!isOpen) return null;

  // Before the first question the panel shrinks to the greeting and starters.
  const fresh = messages.length === 1 && !isLoading;
  // Offline while asking if the rulebook is saved: say it once known, not twice. A shown no-network
  // notice stays meanwhile.
  const holding = shown === 'offline' && rulebookSaved === 'asking' && unavailable !== 'offline';
  const stillWorks = !rulebookFailed && (shown === 'resting' || rulebookSaved === true);
  // A phone's chat is a sheet, so rulebook links close it (conversation kept).
  const stepAside = () => {
    if (phone) toggle();
  };
  const citeAndStep = (href: string, quote: string) => {
    const handled = must(onCite)(href, quote);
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

  const retry = () => void ask(input.trim());
  const body = (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatMessages
        containerRef={messagesContainerRef}
        phone={phone}
        scope={scope}
        messages={messages}
        isLoading={isLoading}
        online={online}
        statusId={statusId}
        retryable={input.trim() !== ''}
        onRetry={retry}
        starters={fresh ? starters : []}
        onStarter={(q) => void ask(q, false)}
        tab={tab}
        linksFor={linksFor}
        citeLinks={citeLinks}
        isCitation={isCitation}
        onCite={onCite && citeAndStep}
        onLink={stepAside}
      />
      <div className="sr-only" aria-live="polite" data-testid="rules-chat-spoken">
        {spoken}
      </div>
      <UnavailableNote
        id={statusId}
        shown={shown && !holding ? shown : null}
        stillWorks={stillWorks}
        // Retry for a browser claiming a network it lacks (captive or dead Wi-Fi), which may return
        // silently.
        onRetry={shown === 'offline' && online && input.trim() ? retry : undefined}
      />
      <ChatForm
        inputRef={inputRef}
        input={input}
        onInput={setInput}
        onSubmit={handleSend}
        isLoading={isLoading}
        online={online}
        statusId={statusId}
        noticeAbove={Boolean(shown && !holding)}
      />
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
 * Holds the chat's open state. `isOpen` and `toggle` let the page own it. That keeps chat and setup
 * card from both opening.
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
