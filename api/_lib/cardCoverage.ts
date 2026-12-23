// What a review of a drafted card is shown that no line cites (#646). The first draft reads a whole
// rulebook and writes a few dozen lines, so it follows the turn and skips what reads like reference:
// glossary entries, what a board or card kind does, a sidebar's limits. The code can see which
// sentences no verified line cites, so the review is handed those that look like rules and asked
// whether any states a rule the part lacks.
//
//   - uncitedSentences() lists the rule-like sentences (a rule word or a number, at least
//     COVERAGE_MIN_CHARS long) that no line's quote holds, by book, page and the [sN] number the
//     model reads (cardSentences.ts), so a line added for one cites it as it cites any.
//   - coverageBlock() writes them as ids and first words: the full text is already in the cached
//     rulebook, so the list stays about a third of its size, and the ask names the part's line
//     count and its limit so a line added past it is merged rather than lost.
//   - COVERAGE_PROMPT_TOKENS holds the review prompt to a budget, so the list is trimmed to fit:
//     the longest rulebooks already fill most of it, and a bigger prompt is slower and costs more.
// Imports no module of the API: it runs under the evals' and scripts' Node as TypeScript.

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

/** The prompt's size in tokens, estimated at three characters a token: the `[sN]` and `[Page n]` markers and the digits tokenize denser than prose, and an over-estimate only trims the list. */
export const tokensOf = (chars: number): number => Math.ceil(chars / 3);

/** Whether a sentence reads like a rule: long enough, with a rule word or a number. */
export const isRuleLike = (sentence: string): boolean =>
  sentence.length >= COVERAGE_MIN_CHARS && RULE_WORD.test(sentence);

/** The rule-like sentences of `books` (each a page-to-sentences map, book 1 first) that no quote of `cited` holds, in book and page order. */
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
 * The block of the review ask that lists `entries`, as many as fit in `room` tokens (the first, in book and page order,
 * which is the order a rulebook states its rules in), or null when there are none or no room for one.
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
