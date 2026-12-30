// The score calculator built from Claude's checked answer (cardDraft.ts), by its type.

import { CARD_BOUNDS } from '../../shared/cards.ts';
import { PLAIN_POINT_KIND } from './cardBacks.ts';
import { textProblem } from './cardText.ts';
import {
  type CalculatorBody,
  type Cited,
  type CategoryCard,
  type Dropped,
  type HandRuleCard,
  type PlainPointKind,
  type PointKindCard,
  type Source,
} from './cardBodies.ts';
import { COUNT_MAX, LABEL_MAX, inRange, rangeProblem } from './cardLimits.ts';
import { checkSources, figureProblem, textOf } from './cardQuotes.ts';
import { type CalculatorAnswer } from './cardShapes.ts';
import { teamNames, teamsLabel } from './cardParts.ts';

/** The ratings from a score up, in order of the score, or null for none. */
function bandsOf(
  bands: readonly { from: number; name: string }[],
  at: readonly Source[],
  dropped: Dropped[],
): { from: number; name: string }[] | null {
  const kept = bands
    .map((b) => ({ from: b.from, name: b.name.trim() }))
    .filter((b) => inRange(b.from, 0) && textProblem(b.name, 'a rating', LABEL_MAX) === null)
    .filter((b) => {
      const problem = figureProblem(at, [b.from]);
      if (problem) dropped.push({ kind: 'calculator', text: b.name, reason: problem });
      return problem === null;
    })
    .sort((x, y) => x.from - y.from);
  return kept.length === 0 || new Set(kept.map((b) => b.from)).size !== kept.length ? null : kept;
}

/** The target for each player count, one for each count, or null when the rulebook gives one target. */
function targetsByCount(targets: readonly { players: number; target: number }[]) {
  const kept = targets
    .filter((t) => t.players >= 1 && t.players <= COUNT_MAX && inRange(t.target, 1))
    .sort((x, y) => x.players - y.players);
  return kept.length === 0 || new Set(kept.map((t) => t.players)).size !== kept.length ? null : kept;
}

/** The kinds of point a team turn brings, each cited and checked; the one plain kind when none are sourced. */
function pointKinds(
  kinds: readonly (Cited & { label: string; note: string; points: number; to: 'self' | 'other' | 'minus' })[],
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
): (PointKindCard | PlainPointKind)[] {
  const kept: PointKindCard[] = [];
  for (const k of kinds) {
    const label = k.label.trim();
    const note = k.note.trim();
    const checked = checkSources(books, k.sources);
    const problem =
      textProblem(label, 'the kind', LABEL_MAX) ??
      (note === '' ? null : textProblem(note, 'its note', 120)) ??
      rangeProblem(k.points, 1, 'it is worth less than one point', 'it is worth') ??
      checked.problem ??
      figureProblem(checked.sources, [k.points], true);
    if (problem) {
      dropped.push({ kind: 'calculator', text: label, reason: problem });
      continue;
    }
    kept.push({ id: `k${kept.length + 1}`, label, note, points: k.points, to: k.to, sources: checked.sources });
  }
  return kept.length > 0 ? kept : [PLAIN_POINT_KIND];
}

/** The categories calculator: its names, and the player counts it is for. */
function categoriesCard(a: CalculatorAnswer, drop: (reason: string) => null, at: Source[]): CalculatorBody | null {
  const names = a.categoryNames.map((n) => n.trim());
  const bad = names.find((n) => textProblem(n, 'a category', 40) !== null);
  if (bad !== undefined) return drop(textProblem(bad, 'a category', 40) ?? '');
  if (names.length < 2) return drop('it has fewer than two categories');
  if (new Set(names).size !== names.length) return drop('two categories have the same name');
  if (a.minPlayers === null || a.maxPlayers === null) return drop('it does not say how many players');
  if (a.minPlayers < 1 || a.maxPlayers > COUNT_MAX || a.maxPlayers < a.minPlayers)
    return drop('its player counts are out of range');
  return { type: 'categories', categories: names, minPlayers: a.minPlayers, maxPlayers: a.maxPlayers, sources: at };
}

/** A JSON list Claude wrote as text, or null when it isn't one. */
function listOf(json: string): unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

type HandInput = Extract<CalculatorBody, { type: 'hands' }>['inputs'][number];

/** The hand entries that are usable, each other one dropped with its reason. */
function handInputsOf(a: CalculatorAnswer, dropped: Dropped[]): HandInput[] {
  const inputs: HandInput[] = [];
  for (const i of a.handInputs) {
    const label = i.label.trim();
    const id = i.id.trim();
    const problem =
      textProblem(label, 'an input', LABEL_MAX) ??
      (id === '' || inputs.some((x) => x.id === id) ? 'an input has no id of its own' : null) ??
      (inRange(i.min, 0) && inRange(i.max, 0) && i.max >= i.min ? null : 'its largest is below its smallest');
    if (problem) dropped.push({ kind: 'calculator', text: label, reason: problem });
    else inputs.push({ ...i, id, label });
  }
  return inputs;
}

/** One hand rule, or why it can't be kept. `taken` are the ids already used. */
function handRuleOf(
  r: CalculatorAnswer['handRules'][number],
  books: readonly Map<number, string[]>[],
  taken: readonly HandRuleCard[],
): { rule: HandRuleCard } | { problem: string } {
  const when = listOf(r.whenJson);
  const give = listOf(r.giveJson);
  const counters = listOf(r.countersJson);
  const id = r.id.trim();
  if (when === null || give === null || counters === null)
    return { problem: 'its conditions, points or counters are not a list' };
  if (id === '' || taken.some((x) => x.id === id)) return { problem: 'a rule has no id of its own' };
  const checked = checkSources(books, r.sources);
  if (checked.problem) return { problem: checked.problem };
  return { rule: { id, for: r.for, when, give, counters, sources: checked.sources } };
}

function handRulesOf(a: CalculatorAnswer, books: readonly Map<number, string[]>[], dropped: Dropped[]): HandRuleCard[] {
  const rules: HandRuleCard[] = [];
  for (const r of a.handRules) {
    const checked = handRuleOf(r, books, rules);
    if ('problem' in checked) dropped.push({ kind: 'calculator', text: `Hand rule ${r.id}`, reason: checked.problem });
    else rules.push(checked.rule);
  }
  return rules;
}

/** What a calculator builder works from: the answer, the books, and where to list what is left out. */
interface Building {
  a: CalculatorAnswer;
  books: readonly Map<number, string[]>[];
  dropped: Dropped[];
  drop: (reason: string) => null;
}

/**
 * The hands calculator: two sides, hand entries and cited rules. Conditions, gives and counters
 * arrive as JSON; gameCards.ts checks their shape on storage.
 */
function handsCard({ a, books, dropped, drop }: Building, at: Source[]): CalculatorBody | null {
  const [one, two] = a.handSides.map((n) => n.trim());
  if (!one || !two) return drop('it does not name its two sides');
  const wrongSide = [one, two].map((n) => textProblem(n, 'a side', 40)).find((p) => p !== null);
  if (wrongSide) return drop(wrongSide);
  if (a.direction === null) return drop('it does not say who wins');
  const inputs = handInputsOf(a, dropped);
  const rules = handRulesOf(a, books, dropped);
  if (rules.length === 0) return drop('no hand rule is sourced');
  const seats: [number[], number[]] | null =
    a.handSeats.length === 2 ? [a.handSeats[0] ?? [], a.handSeats[1] ?? []] : null;
  return {
    type: 'hands',
    sides: [one, two],
    seats,
    inputs,
    rules,
    counters: a.handCounters.map((c) => ({ ...c, label: c.label.trim() })),
    target: a.target,
    rounds: a.rounds,
    direction: a.direction,
    sources: at,
  };
}

const describe = (a: CalculatorAnswer) => `Score Calculator: ${a.type}`;

/** The figures a calculator's source must state for its type (a start of 0 is free). */
export function sourceFigures(
  card: Extract<CalculatorBody, { type: 'scoreboard' | 'teams' | 'hands' }>,
  turnsGiven: boolean,
): (number | null)[] {
  switch (card.type) {
    case 'scoreboard':
      return [card.target, card.rounds, card.start, ...(card.targetByCount?.map((t) => t.target) ?? [])];
    case 'teams':
      // The usual three turns is not the rulebook's when it named none.
      return [card.target, card.turnSeconds, turnsGiven ? card.turns : null];
    case 'hands':
      return [card.target, card.rounds];
  }
}

/** The calculator, dropped whole if its source's quote lacks what it's cited for. */
export function calculatorCard(
  a: CalculatorAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
): CalculatorBody | null {
  const card = builtCalculator(a, books, dropped);
  if (card?.type !== 'scoreboard' && card?.type !== 'teams' && card?.type !== 'hands') return card ?? null;
  const stated = figureProblem(card.sources, sourceFigures(card, a.turns !== null));
  if (stated === null) return card;
  dropped.push({ kind: 'calculator', text: describe(a), reason: stated });
  return null;
}

/** A source of a none or needs-custom card is a bonus: its failing drops the source, not the card. */
function reasonCard({ a, books, dropped, drop }: Building): CalculatorBody | null {
  const optional = checkSources(books, a.sources);
  const { trimmed, problem } = textOf(a.type === 'none' ? a.why : a.reason, 'the reason');
  if (problem) return drop(problem);
  if (a.sources.length > 0 && optional.sources.length === 0)
    dropped.push({ kind: 'calculator', text: trimmed, reason: optional.problem ?? '' });
  return a.type === 'none'
    ? { type: 'none', why: trimmed, sources: optional.sources }
    : { type: 'needs-custom', reason: trimmed, sources: optional.sources };
}

type Category = CalculatorAnswer['categories'][number];

/** Why a sheet box's rate or held box is wrong, or null. */
function boxProblem(c: Category): string | null {
  if (c.count !== null) {
    const counted = rangeProblem(
      c.count,
      CARD_BOUNDS.rateCountMin,
      'its rate counts fewer than one',
      'its rate counts',
    );
    if (counted !== null) return counted;
  }
  if (!inRange(c.points ?? 0, CARD_BOUNDS.ratePointsMin)) return 'its rate has points out of range';
  if ((c.count === null) !== (c.points === null)) return 'its rate is half given';
  if (c.held === null) return null;
  if (c.count !== null) return 'a box is a rate or held, not both';
  return rangeProblem(c.held, 1, 'its held box is below one', 'its held box is');
}

function sheetCard({ a, books, dropped, drop }: Building): CalculatorBody | null {
  if (a.direction === null) return drop('it does not say who wins');
  const categories: CategoryCard[] = [];
  for (const c of a.categories) {
    const label = c.label.trim();
    const checked = checkSources(books, c.sources);
    const problem =
      textProblem(label, 'the category', LABEL_MAX) ??
      boxProblem(c) ??
      checked.problem ??
      figureProblem(checked.sources, [c.count, c.points, c.held], true);
    if (problem) {
      dropped.push({ kind: 'calculator', text: label, reason: problem });
      continue;
    }
    const rate = c.count === null ? null : { count: c.count, points: c.points ?? 0 };
    categories.push({ id: `c${categories.length + 1}`, label, rate, held: c.held, sources: checked.sources });
  }
  return categories.length === 0
    ? drop('no category is sourced')
    : { type: 'sheet', direction: a.direction, categories };
}

function teamsCard({ a, books, dropped, drop }: Building, at: Source[]): CalculatorBody | null {
  const turn =
    a.turnSeconds === null
      ? null
      : rangeProblem(a.turnSeconds, CARD_BOUNDS.turnSecondsMin, 'its turn is shorter than a second', 'its turn is');
  if (turn) return drop(turn);
  const turns = a.turns ?? 0;
  return {
    type: 'teams',
    target: a.target,
    turnSeconds: a.turnSeconds,
    unit: a.unit ?? 'points',
    turns: inRange(turns, 1) ? turns : 3,
    turnsLabel: teamsLabel(a.turnsLabel),
    kinds: pointKinds(a.pointKinds, books, dropped),
    names: teamNames(a.teamNames),
    bands: bandsOf(a.bands, at, dropped),
    twoPlayer: null,
    sources: at,
  };
}

function scoreboardCard({ a, drop }: Building, at: Source[]): CalculatorBody | null {
  const roundsProblem =
    a.rounds === null
      ? null
      : rangeProblem(a.rounds, CARD_BOUNDS.roundsMin, 'its rounds are fewer than one', 'its rounds are');
  if (roundsProblem) return drop(roundsProblem);
  if (a.direction === null || a.start === null || a.negatives === null)
    return drop('it leaves out who wins, the start or negatives');
  return {
    type: 'scoreboard',
    target: a.target,
    rounds: a.rounds,
    direction: a.direction,
    start: a.start,
    negatives: a.negatives,
    targetByCount: targetsByCount(a.targetByCount),
    tokens: null,
    sources: at,
  };
}

function builtCalculator(
  a: CalculatorAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
): CalculatorBody | null {
  const drop = (reason: string) => {
    dropped.push({ kind: 'calculator', text: describe(a), reason });
    return null;
  };
  const building: Building = { a, books, dropped, drop };
  if (a.type === 'none' || a.type === 'needs-custom') return reasonCard(building);
  if (a.type === 'sheet') return sheetCard(building);
  // The scoreboard and the teams take their numbers from their sources.
  const { sources: at, problem } = checkSources(books, a.sources);
  if (problem) return drop(problem);
  if (a.type === 'categories') return categoriesCard(a, drop, at);
  if (a.type === 'hands') return handsCard(building, at);
  return a.type === 'teams' ? teamsCard(building, at) : scoreboardCard(building, at);
}
