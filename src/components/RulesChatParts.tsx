// What the rules chat (RulesChat.tsx) shows: its messages, the unavailability strip and the form.
import ReadingLine from './ReadingLine';
import type { RefObject, SubmitEvent } from 'react';
import { Link } from 'react-router';
import Notice from './Notice';
import { fieldClass, fieldRowClass, checkClass } from './chatClasses';
import { tapTargetClass } from './sharedClasses';
import { AnswerText } from './RulesChatAnswer';
import { bubbleClass } from './rulesChatText';
import type { Unavailable } from './rulesChatStream';
import Clearable from './Clearable';

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  /** A failed request's notice; never sent back as history. */
  error?: boolean;
  /** An answer's asked-on tab: links resolve against it, not the current tab. */
  tab?: string;
}

/**
 * A tab an answer points to. Opens like the tab strip: replacing history, keeping router `state`
 * (see BackLink).
 */
export interface RulebookLink {
  label: string;
  to: string;
  state?: unknown;
}

const UNAVAILABLE: Record<Unavailable, string> = {
  offline: "You're offline — the assistant needs a connection.",
  resting: 'The assistant is resting for today.',
};
// What still works: at the cap, a showable rulebook; offline, only a saved one, as unsaved pages
// can't draw.
const STILL_WORKS = ' The rulebook still works.';

interface Links {
  tab: string | undefined;
  linksFor: ((answer: string, tab?: string) => RulebookLink[]) | undefined;
  citeLinks: ((answer: string, tab?: string) => string) | undefined;
  isCitation: (href: string) => boolean;
  onCite: ((href: string, ...quotes: readonly string[]) => boolean) | undefined;
  onLink: () => void;
}

function Answer({
  msg,
  whole,
  tab,
  linksFor,
  citeLinks,
  isCitation,
  onCite,
  onLink,
}: Links & {
  msg: Message;
  /** The answer is complete, so its links don't come and go mid-stream. */
  whole: boolean;
}) {
  return (
    <div className={bubbleClass(msg.role)}>
      {msg.role === 'assistant' ? (
        <AnswerText
          content={citeLinks?.(msg.content, msg.tab ?? tab) ?? msg.content}
          isCitation={isCitation}
          onCite={onCite}
        />
      ) : (
        msg.content
      )}
      {whole &&
        linksFor?.(msg.content, msg.tab ?? tab).map((l) => (
          <Link
            key={l.to}
            className="mt-2 inline-block font-semibold text-blue hover:underline [&+&]:ml-3"
            to={l.to}
            replace
            state={l.state}
            onClick={onLink}
          >
            Open {l.label} <span aria-hidden="true">→</span>
          </Link>
        ))}
    </div>
  );
}

export function ChatMessages({
  containerRef,
  scope,
  messages,
  isLoading,
  online,
  statusId,
  retryable,
  onRetry,
  starters,
  onStarter,
  ...links
}: Links & {
  containerRef: RefObject<HTMLDivElement | null>;
  scope: string | undefined;
  messages: readonly Message[];
  isLoading: boolean;
  online: boolean;
  statusId: string;
  /** Whether the box holds a question to retry. */
  retryable: boolean;
  onRetry: () => void;
  /** Suggested questions, before the first is asked. */
  starters: readonly string[];
  onStarter: (question: string) => void;
}) {
  const last = messages[messages.length - 1];
  return (
    <div
      className="@container flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-3 pb-4"
      ref={containerRef}
    >
      {scope && <ReadingLine key={scope} scope={scope} />}
      {messages.map((msg, i) => (
        // A notice gets its own key so it mounts fresh and its alert is announced.
        <div key={msg.error ? 'error' : i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          {msg.error ? (
            <div className={`${bubbleClass(msg.role)} flex flex-col items-start gap-2`}>
              <p role="alert">{msg.content}</p>
              <button
                type="button"
                className="cursor-pointer rounded-control border border-blue-tint/35 bg-surface px-3.5 py-1.5 text-[14px] font-semibold text-blue hover:not-disabled:bg-blue-bg disabled:cursor-default disabled:opacity-50"
                onClick={onRetry}
                disabled={!retryable || !online}
                aria-describedby={online ? undefined : statusId}
              >
                Retry
              </button>
            </div>
          ) : (
            <Answer
              msg={msg}
              whole={msg.role === 'assistant' && i > 0 && !(isLoading && i === messages.length - 1)}
              {...links}
            />
          )}
        </div>
      ))}
      {starters.length > 0 && (
        // Four across where the panel is wide, then two rows of two, then one to a row.
        <div className="@container">
          <div
            className="grid grid-cols-1 gap-3 @min-[35rem]:grid-cols-2 @min-[54rem]:grid-cols-4"
            role="group"
            aria-label="Try asking"
          >
            {starters.map((q) => (
              <button
                key={q}
                type="button"
                className={`cursor-pointer rounded-[999px] border border-blue-tint/30 bg-surface px-3 py-1.75 text-center text-[14px] font-medium text-blue hover:not-disabled:bg-blue-bg disabled:cursor-not-allowed disabled:opacity-50 ${tapTargetClass}`}
                onClick={() => onStarter(q)}
                disabled={!online}
                aria-describedby={online ? undefined : statusId}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}
      {isLoading && last?.role !== 'assistant' && (
        <div className="flex justify-start">
          <div className={`${bubbleClass('assistant')} text-text3 italic`}>Thinking...</div>
        </div>
      )}
    </div>
  );
}

/**
 * The unavailability notice strip. Empty, it takes no room but stays a live region. So new text is
 * read out, as in the answer's region.
 */
export function UnavailableNote({
  id,
  shown,
  stillWorks,
  onRetry,
}: {
  id: string;
  shown: Unavailable | null;
  stillWorks: boolean;
  onRetry: (() => void) | undefined;
}) {
  return (
    <div id={id} className="border-t border-border bg-bg px-4 pt-2.5 empty:border-t-0 empty:p-0" aria-live="polite">
      {shown && (
        <Notice tone="info" live={false} action={onRetry ? { label: 'Retry', onClick: onRetry } : undefined}>
          {UNAVAILABLE[shown]}
          {stillWorks && STILL_WORKS}
        </Notice>
      )}
    </div>
  );
}

export function ChatForm({
  inputRef,
  input,
  onInput,
  onSubmit,
  isLoading,
  online,
  statusId,
  noticeAbove,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  input: string;
  onInput: (input: string) => void;
  onSubmit: (e: SubmitEvent) => void;
  isLoading: boolean;
  online: boolean;
  statusId: string;
  /** The strip above draws the rule between them. */
  noticeAbove: boolean;
}) {
  return (
    <form
      aria-label="Ask AI"
      className={`${fieldRowClass} px-4 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] ${noticeAbove ? '' : 'border-t border-border'}`}
      onSubmit={onSubmit}
    >
      <Clearable className="flex-1" value={isLoading ? '' : input} onClear={() => onInput('')}>
        <input
          className={`${fieldClass} max-sm:min-h-11`}
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => onInput(e.target.value)}
          placeholder="Ask a question"
          // Not `disabled`, which would drop focus to the page.
          readOnly={isLoading}
        />
      </Clearable>
      <button
        type="submit"
        className={checkClass}
        disabled={!input.trim() || isLoading || !online}
        aria-describedby={online ? undefined : statusId}
      >
        Send
      </button>
    </form>
  );
}
