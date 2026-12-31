import type { Game, RulebookChange, SubGameKind } from '../data/types';
import { trimEndOf } from '../../shared/trim';
import { fitsTable, isDeck, tableFiltered, type TableFilter } from './filterGames';
import { must } from '../../shared/must.ts';

export interface Rulebook {
  /** The rulebook's slug, or undefined for the game's own rulebook. */
  part?: string;
  /** What its tab says. */
  label: string;
  name: string;
  short: string;
  pdf: string;
  /** The PDF's size in bytes, where the games answer says. */
  bytes?: number;
  /** Where our box differs from it (#663). */
  changes?: RulebookChange[];
  /** Set on the rulebooks of a game inside this one. */
  kind?: SubGameKind;
}

/** Whether a game has a play page: a rulebook, or on its way. */
export const hasPlayPage = (game: Game): boolean => Boolean(game.rules) || game.arriving !== undefined;

/**
 * Tabs of the books a `part` card was drafted from, in source order (1 first; undefined is own).
 * Matches writeUpStore's sourceOf. Later sources aren't on this page. Undefined for non-add-on inner games.
 */
export function cardBooks(game: Game, part?: string): (string | undefined)[] | undefined {
  const own: (string | undefined)[] = [undefined];
  game.moreRules?.forEach((r) => own.push(r.slug));
  if (own.includes(part)) return [part, ...own.filter((p) => p !== part)];
  const s = game.subgames?.find((sub) => sub.slug === part || sub.moreRules?.some((r) => r.slug === part));
  if (!s) return undefined;
  const addOn = s.kind === 'expansion' || s.kind === 'extension';
  if (s.slug === part) return addOn ? [part, ...own] : undefined;
  const tabs = must(s.moreRules).map((r) => r.slug);
  const chain = [part, s.slug, ...tabs.slice(0, tabs.indexOf(must(part)))];
  return addOn ? [...chain, ...own] : chain;
}

/**
 * Every rulebook a rules page shows: own (if any), moreRules, then inner games' and theirs. A
 * deck's own sheet is an overview; else base game unless named.
 */
export function rulebooks(game: Game): Rulebook[] {
  const subs = game.subgames ?? [];
  return [
    ...(game.rules
      ? [
          {
            label: game.rulesLabel ?? (isDeck(subs) ? 'Overview' : 'Base game'),
            name: game.name,
            short: game.short,
            pdf: game.rules,
            ...(game.rulesBytes === undefined ? {} : { bytes: game.rulesBytes }),
            ...(game.rulesChanges === undefined ? {} : { changes: game.rulesChanges }),
          },
        ]
      : []),
    ...(game.moreRules ?? []).map((r) => ({
      part: r.slug,
      label: r.label,
      name: `${game.name}: ${r.label}`,
      short: game.short,
      pdf: r.pdf,
      ...(r.bytes === undefined ? {} : { bytes: r.bytes }),
      ...(r.changes === undefined ? {} : { changes: r.changes }),
    })),
    ...subs
      .filter((s) => s.rules)
      .flatMap((s) => [
        {
          part: s.slug,
          label: s.rulesLabel ?? s.name,
          name: s.name,
          short: s.short,
          pdf: must(s.rules),
          ...(s.rulesBytes === undefined ? {} : { bytes: s.rulesBytes }),
          ...(s.rulesChanges === undefined ? {} : { changes: s.rulesChanges }),
          kind: s.kind,
        },
        ...(s.moreRules ?? []).map((r) => ({
          part: r.slug,
          label: r.label,
          name: `${s.name}: ${r.label}`,
          short: s.short,
          pdf: r.pdf,
          ...(r.bytes === undefined ? {} : { bytes: r.bytes }),
          ...(r.changes === undefined ? {} : { changes: r.changes }),
          kind: s.kind,
        })),
      ]),
  ];
}

/**
 * Extra rulebooks for the assistant, only what the tab needs (thousands of tokens each). A moreRules
 * tab sends itself and earlier ones. Only the shown inner game, as all expansions crowd answers.
 * Add-on tabs get all moreRules.
 */
export function chatParts(game: Game, shown: Rulebook): string[] {
  const own = (game.moreRules ?? []).map((r) => r.slug);
  if (isDeck(game.subgames)) return shown.kind === undefined ? [] : [must(shown.part)];
  const upTo = own.indexOf(shown.part ?? '');
  if (upTo >= 0) return own.slice(0, upTo + 1);
  if (shown.kind === undefined) return [];
  const sub = must(
    must(game.subgames).find((s) => s.slug === shown.part || s.moreRules?.some((r) => r.slug === shown.part)),
  );
  // An add-on is played on top of the finished game (Monster Box assumes Game 7), so all moreRules go.
  const chain = [sub.slug, ...(sub.moreRules ?? []).map((r) => r.slug)];
  return [...own, ...chain.slice(0, chain.indexOf(must(shown.part)) + 1)];
}

/**
 * Says what the assistant reads: the tab's book, then others by label, numbers collapsed ("Game
 * 1–3"). Deck tabs name just theirs.
 */
export function chatScope(game: Game, shown: Rulebook): string {
  const books = rulebooks(game);
  const sent = [books[0], ...chatParts(game, shown).map((p) => must(books.find((b) => b.part === p)))];
  if (isDeck(game.subgames) && shown.kind !== undefined) return `Reading ${shown.label}…`;
  const others = numberRuns(sent.filter((b) => must(b).part !== shown.part).map((b) => must(b).label));
  if (others.length === 0) return books.length === 1 ? `Reading ${game.name} Rulebook…` : `Reading ${shown.label}…`;
  const list = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
  return `Reading ${shown.label}, plus ${list}…`;
}

/** Runs consecutive numbered labels together: Game 1, Game 2, Game 3 become "Game 1–3". */
function numberRuns(labels: string[]): string[] {
  const out: string[] = [];
  let run: { prefix: string; first: number; last: number } | null = null;
  const flush = () => {
    if (run) out.push(run.first === run.last ? `${run.prefix}${run.first}` : `${run.prefix}${run.first}–${run.last}`);
    run = null;
  };
  for (const label of labels) {
    const prefix = trimEndOf(label, /\d/);
    // The label's number, or '' when it ends in none.
    const digits = label.slice(prefix.length);
    if (digits !== '' && run && run.prefix === prefix && Number(digits) === run.last + 1) {
      run.last += 1;
      continue;
    }
    flush();
    if (digits !== '') run = { prefix, first: Number(digits), last: Number(digits) };
    else out.push(label);
  }
  flush();
  return out;
}

/** A rulebook's rules page address, with ?page=N (citedPageParam). */
export function rulebookPath(slug: string, part?: string, page?: number): string {
  const path = part ? `/rules/${slug}/${part}` : `/rules/${slug}`;
  return page === undefined ? path : `${path}?page=${page}`;
}

/** The page a rules page's query asks the reader to open at, or null. */
export function citedPageParam(search: string): number | null {
  const page = new URLSearchParams(search).get('page');
  return page !== null && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : null;
}

/**
 * The Rules link under filters: the own book, unless only an inner game with a book fits (Catan at
 * five). First of several. Decks keep the overview.
 */
export function rulesPathFor(game: Game, state: TableFilter): string {
  const subs = game.subgames ?? [];
  if (!tableFiltered(state) || isDeck(subs) || fitsTable(game, state)) return rulebookPath(game.slug);
  return rulebookPath(game.slug, subs.find((s) => s.rules && fitsTable(s, state))?.slug);
}

/** A table size to ask about: four where the game seats four, else the nearest it does. */
function seats(t: { min: number; max: number }): string {
  const n = Math.min(Math.max(4, t.min), t.max);
  return `${n} ${n === 1 ? 'player' : 'players'}`;
}

const END = 'When does the game end?';

/**
 * Four starter questions per tab. Deck overview asks across games; a deck game, by name. Add-ons
 * ask what changes, further books what's new. Else setup, turns, winning.
 */
export function starterQuestions(game: Game, book: Rulebook): string[] {
  const subs = game.subgames ?? [];
  if (book.part === undefined) {
    if (isDeck(subs))
      return [
        `Which of these games work for ${seats(game)}?`,
        `How do you play ${must(subs[0]).name}?`,
        `How do you win at ${must(subs[1] ?? subs[0]).name}?`,
        `When does ${must(subs[0]).name} end?`,
      ];
    return [`How do we set up for ${seats(game)}?`, 'How does a turn go?', 'How do you win?', END];
  }
  const sub = subs.find((s) => s.slug === book.part || s.moreRules?.some((r) => r.slug === book.part));
  if (!sub) return [`What's new in ${book.label}?`, 'How does a turn go?', 'How do you win?', END];
  // A deck's games are all read on every tab, so a question names its game.
  if (isDeck(subs)) {
    const deal = sub.max === 1 ? `How do we deal ${sub.name}?` : `How do we deal ${sub.name} for ${seats(sub)}?`;
    return [deal, `How does a turn go in ${sub.name}?`, `How do you win at ${sub.name}?`, `When does ${sub.name} end?`];
  }
  return [`What does ${book.label} change?`, `How do we set up for ${seats(sub)}?`, 'How do you win?', END];
}
