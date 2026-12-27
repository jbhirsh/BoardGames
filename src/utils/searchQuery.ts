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
  if (PLAYER_WORD.test(unit) && count <= MAX_PLAYERS) {
    return { used, players: count, chip: { kind: 'players', label: `${count} ${count === 1 ? 'player' : 'players'}` } };
  }
  const mins = MIN_WORD.test(unit) ? count : HOUR_WORD.test(unit) ? count * 60 : 0;
  return mins > 0 ? { used, mins, chip: { kind: 'time', label: timeLabel(0, mins) } } : null;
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
    // "for 4" and "for 60 min": the word "for" goes with the count after it.
    const at = words[i] === 'for' ? i + 1 : i;
    const unit = readUnit(words, at);
    if (unit) {
      endRun();
      if (unit.players) out.players = unit.players;
      if (unit.mins) out.mins = unit.mins;
      out.chips.push(unit.chip);
      i = at + unit.used;
      continue;
    }
    if (
      words[i] === 'for' &&
      COUNT.test(words[i + 1] ?? '') &&
      Number(words[i + 1]) >= 1 &&
      Number(words[i + 1]) <= MAX_PLAYERS
    ) {
      endRun();
      out.players = Number(words[i + 1]);
      out.chips.push({ kind: 'players', label: `${out.players} ${out.players === 1 ? 'player' : 'players'}` });
      i += 2;
      continue;
    }
    let taken = 0;
    for (let n = Math.min(LONGEST_LABEL, words.length - i); n >= 1 && !taken; n--) {
      const id = KEYWORD_OF.get(words.slice(i, i + n).join(' '));
      if (!id) continue;
      endRun();
      if (!out.keywords.includes(id)) out.keywords.push(id);
      out.chips.push({ kind: 'keyword', label: KW[id] });
      taken = n;
    }
    if (taken) {
      i += taken;
      continue;
    }
    run.push(words[i] ?? '');
    i++;
  }
  endRun();
  return out;
}

/**
 * The search without the player count or time it names, so a chip can take its place: "azul for 4
 * players" is "azul".
 */
export function withoutChip(text: string, kind: 'players' | 'time'): string {
  const words = text.split(/\s+/);
  // "for 4 players" first, then "4 players", then "4p".
  for (let n = 3; n >= 1; n--) {
    for (let i = 0; i + n <= words.length;) {
      const { chips, phrases } = parseSearch(words.slice(i, i + n).join(' '));
      if (phrases.length === 0 && chips.length === 1 && chips[0].kind === kind) words.splice(i, n);
      else i++;
    }
  }
  return words.join(' ');
}
