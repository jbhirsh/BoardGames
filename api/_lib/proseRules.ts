import { must } from '../../shared/must.ts';
/**
 * The writing rules a script can judge (ci#406): text in, findings out, pure. The guide in
 * `claude-rules/CLAUDE.md` holds the rest. All text gets sentence and aside limits. Docs (`doc`)
 * also get paragraph, filler and stock phrase limits. "actually" and "completely" carry meaning, so
 * aren't filler. Quotes are hidden.
 *
 * This is the part of jbhirsh/ci's prose/rules.ts that Generate uses: change a rule there first.
 */

const MAX_WORDS = 20;
const MAX_ASIDE = 8;
const MAX_SENTENCES = 6;

// "Not quite" and "absolutely positioned" carry meaning.
const FILLER = /\b(?:absolutely(?! position)|(?<!(?:\bnot|n['’]t) )quite|really|totally|very)\b/i;

const STOCK = [
  /(?:\bnot|n['’]t) (?:just|merely|simply)\b[^.!?]{2,80}?(?:,|;|—|:) ?(?:but|it['’]s|it is|they['’]re|they are)\b/i,
  /\b(?:I hope this helps|let me know if you|great question|as an AI|it['’]s worth noting|it is worth noting|it is important to note|in conclusion)\b/i,
  /\b(?:delv(?:e|es|ing)|tapestry|testament to|pivotal|seamless(?:ly)?|game[- ]chang(?:er|ing)|groundbreaking)\b/i,
];

interface Finding {
  /** the sentence, or the whole paragraph, that breaks a rule */
  text: string;
  /** what is wrong, and how to fix it */
  problem: string;
}

const splitter = new Intl.Segmenter('en', { granularity: 'sentence' });

// Quotes go through masked behind a capital C, so a sentence opening with one still starts anew.
// Characters move into Unicode's private range.
const PRIVATE = 0xf0000;

/** A text as one word. A character past Unicode's first plane becomes "□". */
function masked(text: string): string {
  const moved = [...text].map((c) => {
    const at = c.codePointAt(0) as number;
    return String.fromCodePoint(PRIVATE + (at < 0xffff ? at : 0x25a1));
  });
  return `C${moved.join('')}`;
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const OPENS_A_WORD = /^[^\s\p{L}\p{N}]*[\p{L}\p{N}]/u;

/** The words of a quote: parted at a space only once a word is behind it and one is ahead. */
function quotedWords(text: string): string[] {
  // The runs between spaces, with each space at the odd places.
  const pieces = text.split(/(\s+)/);
  const words: string[] = [];
  let word = pieces[0] ?? '';
  let begun = LETTER_OR_DIGIT.test(word);
  for (let i = 1; i < pieces.length; i += 2) {
    const next = pieces[i + 1] ?? '';
    if (begun && OPENS_A_WORD.test(next)) {
      words.push(word);
      word = next;
    } else word += `${pieces[i]}${next}`;
    begun ||= LETTER_OR_DIGIT.test(next);
  }
  words.push(word);
  return words;
}

/**
 * Quoted words are someone else's: up to three count as themselves, more as one. The closing mark
 * stays, as a stop before it ends the sentence.
 */
function quoted(text: string): string {
  return text.replace(/“[^“”]*”|(?<![\p{L}\p{N}])"[^"]*"(?![\p{L}\p{N}])/gu, (q) => {
    const [end] = /[.!?]?["”]$/.exec(q) as RegExpExecArray;
    const inside = q.slice(0, q.length - end.length);
    const words = quotedWords(inside);
    return (words.length > 3 ? masked(inside) : words.map(masked).join(' ')) + end;
  });
}

/** How many words a text has: runs between spaces that hold a letter or a digit. A dash parts two words. */
function wordsIn(text: string): number {
  return text.split(/[\s—]/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Where a sentence starts with a digit or a small letter ("npm then writes it"), which the splitter runs on past. */
const LOWER_START = /(?<=(?:[\p{L}\p{N}]{2}|[)\u{f0000}-\u{fffff}])\.) (?=[\p{Ll}\p{N}])/u;

/** A paragraph's sentences. */
function sentencesOf(text: string): string[] {
  // A full stop in an abbreviation ends no sentence, but "etc." can also be a sentence's last word.
  const flat = text.replace(/\s+/g, ' ').replace(/\b(e\.g|i\.e|vs|approx|etc(?!\. \p{Lu}))\.(?=[ ,)])/gu, '$1');
  return [...splitter.segment(flat)]
    .flatMap((s) => s.segment.split(LOWER_START))
    .map((s) => s.trim())
    .filter((s) => wordsIn(s) > 0);
}

/** The words of each aside the sentence goes on after. */
function asides(sentence: string): string[] {
  return [...sentence.matchAll(/\(([^()]*)\)(?=[\s,;:]*[\p{L}\p{N}])|(?:—| – )([^—–]*)(?:—| – )/gu)].map((m) =>
    must(m[1] ?? m[2]),
  );
}

/** What is wrong with one paragraph's writing. `doc` adds the rules app text isn't held to. */
export function paragraphFindings(paragraph: string, { doc }: { doc: boolean }): Finding[] {
  const out: Finding[] = [];
  const sentences = sentencesOf(quoted(paragraph));
  for (const text of sentences) {
    const count = wordsIn(text);
    if (count > MAX_WORDS) {
      out.push({
        text,
        problem: `${count} words, over ${MAX_WORDS}: cut words first, then split it or use a list`,
      });
    }
    const long = asides(text).find((a) => wordsIn(a) > MAX_ASIDE);
    if (long !== undefined) {
      out.push({
        text,
        problem: `an aside of ${wordsIn(long)} words, over ${MAX_ASIDE}, interrupts it: give the aside its own sentence`,
      });
    }
    if (!doc) continue;
    const filler = FILLER.exec(text);
    if (filler) out.push({ text, problem: `"${filler[0]}" adds nothing: cut it` });
    const stock = STOCK.map((re) => re.exec(text)).find((m) => m !== null);
    if (stock) out.push({ text, problem: `"${stock[0]}" is a stock phrase: say the fact plainly` });
  }
  if (doc && sentences.length > MAX_SENTENCES) {
    out.push({
      text: paragraph,
      problem: `a paragraph of ${sentences.length} sentences, over ${MAX_SENTENCES}: split it by topic, or use a list`,
    });
  }
  return out;
}
