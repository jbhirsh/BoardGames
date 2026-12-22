// BoardGames#575, piece 1: each card written in code as the stored card (game_cards' `body`) that
// would replace it, with a note for everything the stored shape cannot carry. Pure: run.ts reads the
// databases and writes the files, parity.test.ts holds what is read back to the code card. Runs from
// this branch only, which never merges.

import { CAMPAIGN_GAMES } from '../../src/data/campaignSheet';
import { DECK_SETUP_GAMES } from '../../src/data/deckSetup';
import { SETUP_GAMES, setupCardFor } from '../../src/data/setup';
import {
  CARD_GAMES,
  CATEGORY_GAMES,
  ruleLines,
  SCORE_PAD_KEYS,
  scorePadFor,
  TEAM_GAMES,
  TOKEN_GAMES,
  type RuleLine,
  type ScorePad,
} from '../../src/data/scoreCalculators';
import type { CalculatorJson, ScoringJson, SetupCardJson, Source } from '../../src/data/gameCards';
import type { Cite, SetupCard, SetupLine } from '../../src/data/setupTypes';
import { DOMINION_RULES, ticketRules, WONDERS_RULES } from './padRules';
import { EUCHRE, SPADES } from '../../src/__tests__/helpers/handCards';

/** A game, or a sub-game or rulebook tab of one ('' for the game itself). */
export interface Key {
  game: string;
  part: string;
}

export const keyName = ({ game, part }: Key) => (part ? `${game}.${part}` : game);

export interface Note {
  /** What kind of loss or change it is; the report groups by it. */
  what: string;
  /** The line or field it is about. */
  at: string;
  detail: string;
}

export interface Converted<T> {
  card: T;
  notes: Note[];
}

/**
 * The number a stored source gives the rulebook a code line cites (`part`: the tab's slug, undefined
 * for the line's own), and whether the page opens that book from it. `undefined` cannot be carried.
 */
export type BookOf = (key: Key, part: string | undefined) => number | undefined;

/**
 * What the stored card's reader does (setupCardOf and citesOf): a tab's card names book 1 as the tab, and
 * every other source, and every source of a game's own card, opens the game's own rulebook. Without the
 * database, the numbers are these; run.ts has the real order.
 */
export const readerBookOf: BookOf = (key, part) => {
  if (part === undefined) return key.part ? 2 : 1;
  return part === key.part ? 1 : undefined;
};

export function setupKeys(): Key[] {
  return [...SETUP_GAMES, ...DECK_SETUP_GAMES.map((sub) => `card-deck.${sub}`)].map((slug) => {
    const [game = '', part = ''] = slug.split('.');
    return { game, part };
  });
}

export function padKeys(): Key[] {
  return SCORE_PAD_KEYS.map((path) => {
    const [game = '', part = ''] = path.split('/');
    return { game, part };
  });
}

/** The pads' Scoring Rules, and the Europe map's: Ticket to Ride's one pad says other rules there. */
export const scoringKeys = (): Key[] => [...padKeys(), { game: 'ticket-to-ride', part: 'europe' }];

export const codeSetup = (key: Key): SetupCard => setupCardFor(keyName(key))!;

/** Every (count, level) the card can be asked for. */
export function variantsOf(card: SetupCard): { n: number; experienced: boolean }[] {
  return card.counts.flatMap((n) => (card.levels ? [false, true] : [false]).map((experienced) => ({ n, experienced })));
}

/** The ids of the lines that name who starts, as the rulebook has it (a `{ pick }` line leaves it to the table). */
const STARTER_IDS: ReadonlySet<string> = new Set([
  'first-player',
  'starting-player',
  'ck-first',
  'first-lead',
  'lead',
  'first-card',
]);

export const words = (l: SetupLine) =>
  l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join('');

/** The game's own "Pick a player to go first" step (setupLines.ts's withPickFirst), which the reader adds itself. */
const isAutoPick = (l: SetupLine) => l.id === 'pick-first' && l.page === undefined;

const allOf = (counts: readonly number[], of: readonly number[]) => of.every((n) => counts.includes(n));

interface Entry {
  line: SetupLine;
  at: Set<string>;
  first: number;
}

/** A code setup card as a stored one. */
export function convertSetup(key: Key, card: SetupCard, bookOf: BookOf = readerBookOf): Converted<SetupCardJson> {
  const notes: Note[] = [];
  const variants = variantsOf(card);
  const entries = new Map<string, Entry>();
  const sequences: string[][] = [];
  let autoPick = false;
  let seen = 0;
  for (const { n, experienced } of variants) {
    const lines = card.lines(n, experienced).filter((l) => {
      if (!isAutoPick(l)) return true;
      autoPick = true;
      return false;
    });
    sequences.push(
      lines.map((l) => {
        const id = JSON.stringify(l);
        const entry = entries.get(id) ?? { line: l, at: new Set<string>(), first: seen++ };
        entry.at.add(`${n}|${experienced ? 1 : 0}`);
        entries.set(id, entry);
        return id;
      }),
    );
  }

  // One order for all variants: each variant's own order kept, ties by first appearance.
  const after = new Map<string, Set<string>>([...entries.keys()].map((id) => [id, new Set()]));
  const waits = new Map<string, number>([...entries.keys()].map((id) => [id, 0]));
  for (const seq of sequences)
    seq.slice(1).forEach((id, i) => {
      const before = after.get(seq[i]!)!;
      if (!before.has(id)) {
        before.add(id);
        waits.set(id, waits.get(id)! + 1);
      }
    });
  const order: string[] = [];
  const ready = [...entries.keys()].filter((id) => waits.get(id) === 0);
  while (ready.length > 0) {
    ready.sort((a, b) => entries.get(a)!.first - entries.get(b)!.first);
    const id = ready.shift()!;
    order.push(id);
    for (const next of after.get(id)!) {
      waits.set(next, waits.get(next)! - 1);
      if (waits.get(next) === 0) ready.push(next);
    }
  }
  if (order.length !== entries.size) throw new Error(`${keyName(key)}: the lines have no single order`);

  const sourcesOf = (l: SetupLine): Source[] => {
    const cites: Cite[] =
      l.page === undefined ? [] : [{ page: l.page, quote: l.quote, part: l.part }, ...(l.more ?? [])];
    return cites.flatMap((c) => {
      const book = bookOf(key, c.part);
      if (book === undefined) {
        notes.push({ what: 'cites another rulebook tab', at: l.id, detail: `${c.part} p.${c.page}` });
        return [];
      }
      if (!c.quote) {
        notes.push({ what: 'cites a page without a quote', at: l.id, detail: `p.${c.page}` });
        return [];
      }
      return [{ book, page: c.page, quote: c.quote }];
    });
  };

  const picks = [...entries.values()].some((e) => e.line.text.some((t) => typeof t !== 'string' && 'pick' in t));
  let starter = false;
  const lines: SetupCardJson['lines'] = order.flatMap((id) => {
    const { line, at } = entries.get(id)!;
    const countsAt = (level: number) => card.counts.filter((n) => at.has(`${n}|${level}`));
    const fresh = countsAt(0);
    const old = card.levels ? countsAt(1) : [];
    const both = fresh.filter((n) => old.includes(n));
    const groups: { counts: number[]; level: 'new' | 'experienced' | null }[] = card.levels
      ? [
          { counts: both, level: null },
          { counts: fresh.filter((n) => !both.includes(n)), level: 'new' as const },
          { counts: old.filter((n) => !both.includes(n)), level: 'experienced' as const },
        ].filter((g) => g.counts.length > 0)
      : [{ counts: fresh, level: null }];
    const starts =
      !autoPick && STARTER_IDS.has(line.id) && !line.text.some((t) => typeof t !== 'string' && 'pick' in t);
    starter ||= starts;
    const sources = sourcesOf(line);
    return groups.map((g) => ({
      id: line.id,
      text: line.text.map((t) => (typeof t === 'string' ? t : { ...t })),
      counts: allOf(g.counts, card.counts) ? null : g.counts,
      level: g.level,
      starts,
      sources,
    }));
  });
  if (!autoPick && !picks && !starter)
    notes.push({
      what: 'names no starter',
      at: 'card',
      detail: 'the reader would add "Pick a player to go first", which the code card does not have',
    });
  return {
    card: { counts: [...card.counts], levels: !!card.levels, lines },
    notes: [...new Map(notes.map((x) => [JSON.stringify(x), x])).values()],
  };
}

/** A pad's Scoring Rules as the code page has them: lines for the player counts they are said at. */
export interface CodeRule {
  line: RuleLine;
  counts: number[] | null;
}

export function codeRules(key: Key): { rules: CodeRule[]; notes: Note[] } {
  const pad = (scorePadFor(key.game, key.part) ?? scorePadFor(key.game))!;
  const notes: Note[] = [];
  const all = (lines: readonly RuleLine[]) => lines.map((line) => ({ line, counts: null }));
  switch (pad.kind) {
    case 'seven-wonders':
      return { rules: all(WONDERS_RULES), notes };
    case 'dominion':
      return { rules: all(DOMINION_RULES), notes };
    case 'ticket-to-ride':
      // Europe's tab opens the same pad set for its map: its rules are the tab's own card.
      return { rules: all(ticketRules(key.part === 'europe' ? 'europe' : 'usa')), notes };
    case 'rounds':
      return { rules: all(ruleLines(CARD_GAMES[pad.game].rule)), notes };
    case 'tokens':
      return { rules: all(TOKEN_GAMES[pad.game].rules), notes };
    case 'campaign': {
      const { outcomes, rules } = CAMPAIGN_GAMES[pad.game];
      return {
        rules: all([
          ...outcomes.map((l) => ({
            ...l,
            outcome: l.text.startsWith('You win')
              ? ('win' as const)
              : l.text.startsWith('You lose')
                ? ('lose' as const)
                : null,
          })),
          ...rules,
        ]),
        notes,
      };
    }
    case 'teams': {
      const game = TEAM_GAMES[pad.game];
      if (game.twoPlayer)
        notes.push({
          what: 'two-player mode has its own rules',
          at: 'twoPlayer.rules',
          detail: game.twoPlayer.rules.map((r) => r.text).join(' / '),
        });
      return { rules: all(game.rules), notes };
    }
    case 'categories': {
      const game = CATEGORY_GAMES[pad.game];
      const counts = Array.from({ length: game.maxPlayers - game.minPlayers + 1 }, (_, i) => game.minPlayers + i);
      const found = new Map<string, CodeRule & { counts: number[] }>();
      for (const n of counts)
        for (const line of game.rules(n)) {
          const entry = found.get(line.text) ?? { line, counts: [] };
          entry.counts.push(n);
          found.set(line.text, entry);
        }
      return {
        rules: [...found.values()].map((e) => ({ line: e.line, counts: allOf(e.counts, counts) ? null : e.counts })),
        notes,
      };
    }
  }
}

export function convertScoring(key: Key, bookOf: BookOf = readerBookOf): Converted<ScoringJson> {
  const { rules, notes } = codeRules(key);
  return {
    card: {
      rules: rules.map(({ line, counts }, i) => {
        const cites: Cite[] =
          line.page === undefined
            ? []
            : [{ page: line.page, quote: line.quote, part: line.part }, ...(line.more ?? [])];
        const sources = cites.flatMap((c) => {
          const book = bookOf(key, c.part);
          if (book === undefined || !c.quote) {
            notes.push({
              what: c.quote ? 'cites another rulebook tab' : 'cites a page without a quote',
              at: `r${i + 1}`,
              detail: `p.${c.page}: ${line.text}`,
            });
            return [];
          }
          return [{ book, page: c.page, quote: c.quote }];
        });
        return { id: `r${i + 1}`, text: line.text, counts, outcome: line.outcome ?? null, sources };
      }),
    },
    notes,
  };
}

/** What a stored calculator needs and the code pad has no words for: every type wants at least one source. */
const NEEDS_SOURCE: Note = {
  what: 'calculator needs a quoted source',
  at: 'sources',
  detail: 'the code pad cites none, so the card cannot be saved as it is',
};

/** What a code pad's screen does that the stored card's screen does not. */
const SCREEN: Partial<Record<string, string>> = {
  uno: 'the pad asks who went out and the hands left, then adds them; a scoreboard takes one typed score each',
  rummy: 'the pad asks who went out and the hands left, then adds them; a scoreboard takes one typed score each',
  hearts: 'the pad has Shoot the moon and warns when a hand is not 26; a scoreboard has neither',
  golf: 'the pad calls a round a Hole; a scoreboard says Round',
  spades: 'the pad warns when the tricks are not 13',
};

export function convertCalculator(key: Key): Converted<CalculatorJson> {
  const pad: ScorePad = scorePadFor(key.game, key.part)!;
  const notes: Note[] = [];
  const unsourced = (card: CalculatorJson) => {
    notes.push(NEEDS_SOURCE);
    return { card, notes };
  };
  switch (pad.kind) {
    case 'seven-wonders':
    case 'dominion':
    case 'ticket-to-ride':
    case 'campaign':
      return {
        card: { type: 'needs-custom', reason: 'This game has a score screen written for it.', sources: [] },
        notes,
      };
    case 'rounds': {
      const screen = SCREEN[pad.game];
      if (screen) notes.push({ what: 'screen differs', at: pad.game, detail: screen });
      if (pad.game === 'spades' || pad.game === 'euchre')
        return unsourced({ ...(pad.game === 'spades' ? SPADES : EUCHRE), sources: [] });
      const { goal } = CARD_GAMES[pad.game];
      return unsourced({
        type: 'scoreboard',
        target: 'to' in goal ? goal.to : null,
        rounds: 'rounds' in goal ? goal.rounds : null,
        direction: goal.low ? 'low' : 'high',
        targetByCount: null,
        start: 0,
        negatives: pad.game === 'golf',
        tokens: null,
        sources: [],
      });
    }
    case 'tokens': {
      const { toWin } = TOKEN_GAMES[pad.game];
      notes.push({
        what: 'screen differs',
        at: pad.game,
        detail: 'the pad taps a token onto a player; a scoreboard adds a typed round',
      });
      return unsourced({
        type: 'scoreboard',
        target: Math.min(...Object.values(toWin)),
        rounds: null,
        direction: 'high',
        targetByCount: Object.entries(toWin).map(([players, target]) => ({ players: Number(players), target })),
        start: 0,
        negatives: false,
        tokens: 'heart',
        sources: [],
      });
    }
    case 'categories': {
      const { categories, minPlayers, maxPlayers } = CATEGORY_GAMES[pad.game];
      return unsourced({ type: 'categories', categories: [...categories], minPlayers, maxPlayers, sources: [] });
    }
    case 'teams': {
      const game = TEAM_GAMES[pad.game];
      const bands = game.bands ? [...game.bands] : null;
      const kinds = (list: typeof game.kinds) => list.map((k) => ({ ...k, sources: [] }));
      return unsourced({
        type: 'teams',
        target: null,
        turnSeconds: game.seconds,
        unit: game.unit,
        turns: game.turns,
        turnsLabel: game.turnsLabel,
        kinds: kinds(game.kinds),
        names: game.teamNames ? [...game.teamNames] : null,
        bands,
        twoPlayer: game.twoPlayer
          ? { kinds: kinds(game.twoPlayer.kinds), turnsLabel: game.twoPlayer.turnsLabel, bands }
          : null,
        sources: [],
      });
    }
  }
}
