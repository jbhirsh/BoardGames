import { useEffect, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import { normalizeWord } from '../utils/wordList';
import { wiktionaryPage } from '../utils/wiktionary';
import type { Meaning } from '../utils/wiktionary';
import { loadWordList } from '../client/wordList';
import { lookUp } from '../client/dictionary';
import Notice from './Notice';
import { checkClass, fieldClass, fieldRowClass, panelClass } from './chatClasses';
import { present } from '../../shared/must.ts';
import Clearable from './Clearable';

/**
 * The verdict comes instantly from public/words/ (ENABLE plus newer words). Missing words are
 * `unlisted` while Wiktionary is asked, never a red ✗ if unreachable. It says `valid` for a
 * playable sense, `invalid` only when it has none. `meanings`: undefined loading, null unavailable.
 * `unchecked`: neither list nor dictionary.
 */
type Verdict =
  | { status: 'valid'; word: string; source: 'list' | 'dictionary'; meanings?: Meaning[] | null }
  | { status: 'unlisted'; word: string; dictionary: 'asking' | 'unreachable' }
  | { status: 'invalid'; word: string }
  | { status: 'unchecked'; word: string };

/**
 * A verdict or a note. `letters` means not one word of letters. `short` is a lone letter,
 * unplayable here though Wiktionary has "a".
 */
type Result = Verdict | { status: 'letters' } | { status: 'short' };

/** Bananagrams' shortest word, and ENABLE's. */
const MIN_LETTERS = 2;

// Wiktionary text is CC BY-SA 4.0: credit, source, licence, and that it was shortened.
const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

const STATUS_TEXT: Record<Verdict['status'], string> = {
  valid: 'Valid word',
  unlisted: 'Not in our word list',
  invalid: 'Not a valid word',
  unchecked: "Couldn't check right now",
};

const STATUS_ICON: Record<Verdict['status'], string> = { valid: '✓', unlisted: '?', invalid: '✗', unchecked: '?' };
// Badge: green word, red none, info unlisted, grey unchecked.
const verdictClasses: Record<Verdict['status'], string> = {
  valid: 'border-ok-tint/25 bg-ok-tint/12 text-ok-fg',
  invalid: 'border-bad-tint/20 bg-bad-tint/10 text-bad-fg',
  unlisted: 'border-info-border bg-info-bg text-info-fg',
  unchecked: 'border-gray-tint/25 bg-gray-tint/12 text-text2',
};
// A line under the badge.
const noteClass = 'mx-0.5 mt-2 text-[12px] leading-normal text-text2';
// What the box says before there is an answer, and while it comes.
const emptyClass = 'px-5 py-8 text-center text-[14px] text-text3';

export default function WordChecker() {
  const [input, setInput] = useState('');
  // Checking: awaiting the list. Locked: awaiting the dictionary without a list, the only locking
  // wait, since locking closes phone keyboards.
  const [isChecking, setIsChecking] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Each check or retry takes the next number; only the latest one answers.
  const latest = useRef(0);

  // Start fetching the list on arrival, so the first check doesn't wait on it.
  useEffect(() => {
    void loadWordList();
  }, []);

  /** Asks the dictionary about a word the list lacks, and settles its verdict. */
  async function askDictionary(word: string, request: number) {
    setResult({ status: 'unlisted', word, dictionary: 'asking' });
    const lookup = await lookUp(word);
    if (request !== latest.current) return;
    if (lookup?.found) setResult({ status: 'valid', word, source: 'dictionary', meanings: lookup.meanings });
    else if (lookup) setResult({ status: 'invalid', word });
    else setResult({ status: 'unlisted', word, dictionary: 'unreachable' });
  }

  async function check(word: string) {
    const request = ++latest.current;
    setIsChecking(true);
    setResult(null);

    const words = await loadWordList();
    if (request !== latest.current) return;
    setIsChecking(false);
    if (words?.has(word)) {
      // The verdict is in; the definitions follow when the dictionary answers.
      setResult({ status: 'valid', word, source: 'list' });
      const lookup = await lookUp(word);
      if (request !== latest.current) return;
      setResult({ status: 'valid', word, source: 'list', meanings: lookup?.found ? lookup.meanings : null });
      return;
    }
    if (words) {
      await askDictionary(word, request);
      return;
    }

    // No list (offline first visit, or load failure): wait for the dictionary.
    setIsChecking(true);
    setIsLocked(true);
    const lookup = await lookUp(word);
    setIsChecking(false);
    setIsLocked(false);
    if (request !== latest.current) return;
    if (lookup?.found) setResult({ status: 'valid', word, source: 'dictionary', meanings: lookup.meanings });
    else if (lookup) setResult({ status: 'invalid', word });
    else setResult({ status: 'unchecked', word });
  }

  /** Try again: the same question, with the box ready for the next word. */
  function retry(run: () => Promise<void>) {
    present(inputRef.current).focus();
    void run();
  }

  function handleCheck(e: SubmitEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    const word = normalizeWord(input);
    if (!word || word.length < MIN_LETTERS) {
      // Supersedes a check still waiting on the list, which won't clear this.
      latest.current++;
      setIsChecking(false);
      setResult({ status: word ? 'short' : 'letters' });
      return;
    }
    void check(word);
  }

  return (
    // Sizes to its answer, field on top, near thumb and keyboard, away from the home indicator.
    <section className={`${panelClass} h-auto`} aria-label="Word Checker">
      {/* Field and answer share a 16px inset so edges align. */}
      <form className={`${fieldRowClass} border-b border-border px-4 py-3`} onSubmit={handleCheck}>
        {/* iOS would otherwise capitalize and autocorrect the looked-up word. */}
        <Clearable className="flex-1" value={isLocked ? '' : input} onClear={() => setInput('')}>
          <input
            className={fieldClass}
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Enter a word..."
            disabled={isLocked}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </Clearable>
        <button type="submit" className={checkClass} disabled={!input.trim() || isLocked}>
          Check
        </button>
      </form>
      {/* Announced as it changes: a verdict can follow the first answer. */}
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4" aria-live="polite">
        {result?.status === 'letters' && (
          <Notice tone="info">Use one word of letters only, without spaces, hyphens or apostrophes.</Notice>
        )}
        {result?.status === 'short' && <Notice tone="info">Words need at least two letters.</Notice>}
        {result && result.status !== 'letters' && result.status !== 'short' && (
          <div>
            <div
              className={`flex items-center gap-3 rounded-control border px-4 py-3 text-[14px] ${verdictClasses[result.status]}`}
            >
              <span className="w-5.5 text-center text-[22px] leading-none font-bold" aria-hidden="true">
                {STATUS_ICON[result.status]}
              </span>
              <span className="text-[22px] font-bold lowercase">{result.word}</span>
              <span className="ml-auto text-[14px] font-semibold">{STATUS_TEXT[result.status]}</span>
            </div>
            {result.status === 'valid' && result.source === 'dictionary' && (
              <p className={noteClass}>Not in our word list, but the dictionary has it.</p>
            )}
            {result.status === 'unlisted' && result.dictionary === 'asking' && (
              <p className={noteClass}>Checking the dictionary…</p>
            )}
            {result.status === 'unlisted' && result.dictionary === 'unreachable' && (
              <Notice
                tone="warning"
                className="mt-2"
                action={{
                  label: 'Try again',
                  onClick: () => retry(() => askDictionary(result.word, ++latest.current)),
                }}
              >
                The dictionary couldn&apos;t be reached to double-check.
              </Notice>
            )}
            {result.status === 'unchecked' && (
              <Notice
                tone="warning"
                className="mt-2"
                action={{ label: 'Try again', onClick: () => retry(() => check(result.word)) }}
              >
                Neither the word list nor the dictionary could be reached.
              </Notice>
            )}
            {result.status === 'valid' && result.meanings === undefined && (
              <p className={noteClass}>Looking up the meaning…</p>
            )}
            {result.status === 'valid' && result.meanings && (
              <div className="mt-4 flex flex-col gap-3">
                {result.meanings.map((meaning, j) => (
                  <div key={j} className="flex flex-col gap-1">
                    <div className="text-[12px] font-bold tracking-[0.5px] text-blue uppercase">
                      {meaning.partOfSpeech}
                    </div>
                    {meaning.definitions.slice(0, 2).map((def, k) => (
                      <div key={k} className="pl-1 text-[14px] leading-normal text-text">
                        <span className="font-semibold text-text3">{k + 1}.</span> {def.definition}
                        {def.example && <div className="mt-1 pl-4 text-[14px] text-text3 italic">"{def.example}"</div>}
                      </div>
                    ))}
                  </div>
                ))}
                <p className="text-[12px] leading-normal text-text2 [&_a]:underline [&_a]:underline-offset-2">
                  Definitions from{' '}
                  <a href={wiktionaryPage(result.word)} target="_blank" rel="noopener noreferrer">
                    Wiktionary
                  </a>{' '}
                  (
                  <a href={LICENCE_URL} target="_blank" rel="noopener noreferrer">
                    CC BY-SA 4.0
                  </a>
                  ), shortened
                </p>
              </div>
            )}
          </div>
        )}
        {!result && !isChecking && (
          <div className={emptyClass}>Type a word to check if it's valid for word games like Bananagrams.</div>
        )}
        {isChecking && <div className={emptyClass}>Checking...</div>}
      </div>
    </section>
  );
}
