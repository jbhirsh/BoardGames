import type { KeywordId } from '../data/types';
import { KW } from '../data/keywords';
import { MAX_PLAYERS } from './playersPad';
import { timeLabel } from './timeLabel';

/**
 * Search also reads keywords ("party"), player counts ("4p") and play times ("60 min"). The rest
 * searches names and descriptions. Bare numbers aren't read, so "7 wonders" stays searchable.
 */
interface SearchChip {
  kind: 'keyword' | 'players' | 'time';
  label: string;
}

export interface ParsedSearch {
  keywords: KeywordId[];
  /** 0 when the search names no player count. */
  players: number;
  /** Exact minutes; 0 when the search names no time. */
  mins: number;
  /** The text between the parts above, each run of words searched as one phrase. */
  phrases: string[];
  /** One for each part understood, in the order typed. */
  chips: SearchChip[];
}

const KEYWORD_OF = new Map(
  (Object.entries(KW) as [KeywordId, string][]).map(([id, label]) => [label.toLowerCase(), id] as const),
);
const LONGEST_LABEL = Math.max(...[...KEYWORD_OF.keys()].map((l) => l.split(' ').length));

const PLAYER_WORD = /^(?:players?|p)$/;
const MIN_WORD = /^(?:mins?|minutes?|m)$/;
const HOUR_WORD = /^(?:hours?|hrs?|h)$/;
const COUNT = /^\d{1,3}$/;
const COUNT_WITH_UNIT = /^(\d{1,3})([a-z]+)$/;

/** A count and its unit at `i` ("4 players", "4p", "60min"): how many words it takes, and what it means. */
function readUnit(
  words: string[],
  i: number,
): { used: number; chip: SearchChip; players?: number; mins?: number } | null {
  const word = words[i] ?? '';
  const joined = COUNT_WITH_UNIT.exec(word);
  const [count, unit, used] = joined
    ? [Number(joined[1]), joined[2] ?? '', 1]
    : COUNT.test(word)
      ? [Number(word), words[i + 1] ?? '', 2]
      : [0, '', 0];
  if (count < 1) return null;
  if (PLAYER_WORD.test(unit) && count <= MAX_PLAYERS) return { used, players: count, chip: playersChip(count) };
  const mins = MIN_WORD.test(unit) ? count : HOUR_WORD.test(unit) ? count * 60 : 0;
  return mins > 0 ? { used, mins, chip: { kind: 'time', label: timeLabel(0, mins) } } : null;
}

const playersChip = (count: number): SearchChip => ({
  kind: 'players',
  label: `${count} ${count === 1 ? 'player' : 'players'}`,
});

/** The players or time asked for at `i`, and how many words it takes. "for 4" and "for 60 min": the word "for" goes with the count after it. */
function readAsk(words: string[], i: number): ReturnType<typeof readUnit> {
  const isFor = words[i] === 'for';
  const at = isFor ? i + 1 : i;
  const unit = readUnit(words, at);
  if (unit) return { ...unit, used: at + unit.used - i };
  const count = Number(words[at]);
  return isFor && COUNT.test(words[at] ?? '') && count >= 1 && count <= MAX_PLAYERS
    ? { used: 2, players: count, chip: playersChip(count) }
    : null;
}

/** The keyword whose label starts at `i`, the longest first. */
function readKeyword(words: string[], i: number): { id: KeywordId; used: number } | null {
  for (let used = Math.min(LONGEST_LABEL, words.length - i); used >= 1; used--) {
    const id = KEYWORD_OF.get(words.slice(i, i + used).join(' '));
    if (id) return { id, used };
  }
  return null;
}

export function parseSearch(text: string): ParsedSearch {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const out: ParsedSearch = { keywords: [], players: 0, mins: 0, phrases: [], chips: [] };
  let run: string[] = [];
  const endRun = () => {
    if (run.length > 0) out.phrases.push(run.join(' '));
    run = [];
  };

  for (let i = 0; i < words.length;) {
    const ask = readAsk(words, i);
    if (ask) {
      endRun();
      if (ask.players) out.players = ask.players;
      if (ask.mins) out.mins = ask.mins;
      out.chips.push(ask.chip);
      i += ask.used;
      continue;
    }
    const keyword = readKeyword(words, i);
    if (keyword) {
      endRun();
      if (!out.keywords.includes(keyword.id)) out.keywords.push(keyword.id);
      out.chips.push({ kind: 'keyword', label: KW[keyword.id] });
      i += keyword.used;
      continue;
    }
    run.push(words[i] ?? '');
    i++;
  }
  endRun();
  return out;
}
