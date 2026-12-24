// What a drafted card's review sees that no line cites (#646). The draft skips reference-like
// text, such as glossaries and sidebar limits. So uncited rule-like sentences go to the review.
//
// The list is trimmed to a token budget. No API imports: it runs under Node.

/** A sentence of a rulebook that looks like a rule and that no line cites. */
export interface Uncited {
  /** The rulebook's number in the request (1 is the game). */
  book: number;
  page: number;
  /** The sentence's number on its page, the `[sN]` the model reads. */
  n: number;
  text: string;
}

/** A place a verified line cites. */
export interface CitedPlace {
  book: number;
  page: number;
  /** The quote ends on this page, the next one: it counts as cited on both. */
  endPage?: number;
  quote: string;
}

export const COVERAGE_MIN_CHARS = 25;
/** The most tokens of one review prompt (system, rulebooks, draft and list), a budget for speed and cost. */
export const COVERAGE_PROMPT_TOKENS = 85_000;
const WORDS_SHOWN = 8;

const RULE_WORD = /\b(?:must|may|cannot|can't|instead|only|never|always|unless)\b|\d/i;

/** Prompt tokens, at three characters each (markers and digits tokenize densely); overestimating only trims. */
export const tokensOf = (chars: number): number => Math.ceil(chars / 3);

/** Whether a sentence reads like a rule: long enough, with a rule word or a number. */
export const isRuleLike = (sentence: string): boolean =>
  sentence.length >= COVERAGE_MIN_CHARS && RULE_WORD.test(sentence);

/** Rule-like sentences of `books` (page to sentences, book 1 first) that no quote of `cited` holds. */
export function uncitedSentences(
  books: readonly ReadonlyMap<number, readonly string[]>[],
  cited: readonly CitedPlace[],
): Uncited[] {
  const quoted = new Map<string, string>();
  for (const { book, page, endPage, quote } of cited) {
    for (const on of [page, endPage ?? page]) {
      const key = `${book}:${on}`;
      quoted.set(key, `${quoted.get(key) ?? ''}\n${quote}`);
    }
  }
  return books.flatMap((pages, i) =>
    [...pages].flatMap(([page, sentences]) =>
      sentences.flatMap((text, at) =>
        isRuleLike(text) && !(quoted.get(`${i + 1}:${page}`) ?? '').includes(text)
          ? [{ book: i + 1, page, n: at + 1, text }]
          : [],
      ),
    ),
  );
}

/** A sentence's first words, cut with "…" where more follow. */
const firstWords = (text: string): string => {
  const words = text.split(' ');
  return words.length > WORDS_SHOWN ? `${words.slice(0, WORDS_SHOWN).join(' ')}…` : text;
};

/** The ask's list of sentences, with what to do with them. */
export interface CoveragePart {
  /** What the part is called in the ask ("HOWTO", "SCORING"). */
  name: string;
  /** The lines the draft has, and the most the card keeps. */
  lines: number;
  max: number;
}

/**
 * The review block of `entries` that fits `room` tokens, first in order; null if none fit. Ids and
 * first words only, as the rulebook is cached. Names the line limit, so extras get merged.
 */
export function coverageBlock(entries: readonly Uncited[], part: CoveragePart, room: number): string | null {
  const head =
    `These sentences of the rulebooks read like rules and no line of any part cites them, each as book, page and [sN] with its first words (the whole sentence is in the rulebook above). ` +
    `For each that states a rule of ${part.name} that the draft leaves out, add a line that cites it; what a board, card, piece or action kind does or scores, one by one, is a rule too, never left out as card-by-card. ` +
    `Skip flavor, examples, credits, the text of one card, and what belongs to another part. ` +
    `The draft has ${part.lines} of the ${part.max} lines the card keeps, and a line past ${part.max} is lost: to add one beyond that, merge related small rules into one line or drop the weakest.`;
  const lines: string[] = [];
  let used = tokensOf(head.length + 40);
  for (const { book, page, n, text } of entries) {
    const line = `book ${book}, page ${page}, [s${n}] ${firstWords(text)}`;
    used += tokensOf(line.length + 1);
    if (used > room) break;
    lines.push(line);
  }
  return lines.length === 0 ? null : `${head}\n<uncited-sentences>\n${lines.join('\n')}\n</uncited-sentences>`;
}
