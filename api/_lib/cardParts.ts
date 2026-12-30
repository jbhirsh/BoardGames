// The setup, scoring and how to play cards built from Claude's checked answer (cardDraft.ts).

import { textProblem } from './cardText.ts';
import {
  HOWTO_SECTIONS,
  TURN_MAX,
  TURN_MIN,
  type Dropped,
  type HowtoCardBody,
  type HowtoLineCard,
  type RuleCard,
  type ScoringCardBody,
  type SetupCardBody,
  type SetupFact,
  type SetupLineCard,
  type Source,
} from './cardBodies.ts';
import { must } from '../../shared/must.ts';
import { type HowtoAnswer, type ScoringAnswer, type SetupAnswer } from './cardShapes.ts';
import { COUNT_MAX, HOWTO_MAX, LINES_MAX, PHASE_MAX, RULES_MAX, TEAM_NAME_MAX, pastLimit } from './cardLimits.ts';
import {
  checkSources,
  checkedLine,
  figureProblem,
  ownCounts,
  playerCounts,
  ruleProblem,
  setupText,
  setupTextProblem,
} from './cardQuotes.ts';

export function setupCard(
  answer: SetupAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
  players: string | null,
): SetupCardBody | null {
  const named = [...new Set(answer.counts)].filter((n) => n >= 1 && n <= COUNT_MAX).sort((a, b) => a - b);
  // A rulebook that names no counts leaves the game's own players line ("2–12", "4") to say them.
  const counts = named.length > 0 ? named : playerCounts(players);
  const lines: SetupLineCard[] = [];
  for (const line of answer.lines) {
    const { trimmed, sources, problem: lineProblem } = checkedLine(books, line.text, line.sources, line.counts);
    const problem = lineProblem ?? setupTextProblem(setupText(trimmed));
    const own =
      line.counts === null ? null : [...new Set(line.counts)].filter((n) => counts.includes(n)).sort((a, b) => a - b);
    const reason = problem ?? ruleProblem(own, trimmed);
    const why = reason ?? (lines.length >= LINES_MAX ? pastLimit(LINES_MAX) : null);
    if (why) {
      dropped.push({ kind: 'setup', text: trimmed, reason: why });
      continue;
    }
    lines.push({
      id: `s${lines.length + 1}`,
      text: setupText(trimmed),
      counts: own,
      level: line.level,
      starts: line.starts,
      sources,
    });
  }
  if (lines.length > 0 && counts.length === 0)
    dropped.push({ kind: 'setup', text: 'Setup card', reason: 'it names no player counts' });
  if (lines.length === 0 || counts.length === 0) return null;
  return { counts, levels: lines.some((l) => l.level !== null), lines, ...startFacts(answer, books, dropped) };
}

/** "a minute", "one minute", "1-minute": a minute said as one, which no figure check asks of a 1. */
const ONE_MINUTE = /\b(a|one|1)[ -]minute\b/i;

/** Why a turn's length is not stored: out of bounds, or not in its quotes. A quote may give it in minutes. */
function turnProblem(sources: readonly Source[], seconds: number): string | null {
  if (seconds < TURN_MIN || seconds > TURN_MAX) return 'no timer runs that long';
  const quotes = sources.map((s) => s.quote).join(' ');
  const inMinutes =
    seconds === 60 ? ONE_MINUTE.test(quotes) : /minute/i.test(quotes) && !figureProblem(sources, [seconds / 60]);
  return inMinutes ? null : figureProblem(sources, [seconds]);
}

/** A fact about who starts is drawn as it is, so it holds no list and no bold. */
const FACT_RE = /^(?!.*\*\*).{1,240}$/;

/**
 * What the rulebook gives about who starts and timing. `teams` and `teamTimer` are taken as answered.
 * Each other fact is checked against the rulebook and dropped on its own.
 */
function startFacts(
  answer: SetupAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
): Partial<SetupCardBody> {
  const drop = (text: string, reason: string) => dropped.push({ kind: 'setup', text, reason });
  const sentence = ([fact]: SetupAnswer['starter']): SetupFact | undefined => {
    if (!fact) return undefined;
    const { trimmed, sources, problem } = checkedLine(books, fact.text, fact.sources, null);
    const why = problem ?? (FACT_RE.test(trimmed) ? null : 'it is not one plain sentence');
    if (!why) return { text: trimmed, sources };
    drop(trimmed, why);
    return undefined;
  };
  const facts: Partial<SetupCardBody> = {};
  const starter = sentence(answer.starter);
  if (starter) facts.starter = starter;
  if (answer.teams) facts.teams = true;
  const [turn] = answer.turn;
  if (turn) {
    const { sources, problem } = checkSources(books, turn.sources);
    const why = problem ?? turnProblem(sources, turn.seconds);
    if (why) drop(`A turn of ${turn.seconds} seconds`, why);
    else facts.turnSeconds = turn.seconds;
  }
  if (!answer.teamTimer) return facts;
  facts.teamTimer = true;
  const names = answer.teamNames.map((n) => n.trim());
  if (names.length === 0) return facts;
  const [one, two] = names;
  if (
    names.length !== 2 ||
    !names.every((n) => inRulebook(books, n)) ||
    must(one).toLowerCase() === must(two).toLowerCase()
  ) {
    drop(`Team names: ${names.join(', ')}`, 'the rulebook does not give two such names');
    return facts;
  }
  facts.teamNames = [must(names[0]), must(names[1])];
  const startingTeam = sentence(answer.startingTeam);
  if (!startingTeam) return facts;
  // The picker picks among the first team's players, so the sentence has to be about that team.
  if (hasName(startingTeam.text, must(one))) facts.startingTeam = startingTeam;
  else drop(startingTeam.text, `it does not name ${one}, the first team`);
  return facts;
}

/** A text's words, each between single spaces. */
const spaced = (text: string): string => ` ${text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Whether `words` say `name` as whole words, whatever its case and punctuation. */
const hasName = (words: string, name: string): boolean =>
  spaced(words.toLowerCase()).includes(spaced(name.toLowerCase()));

/** Whether a team's name is plain text, short enough to store and in some rulebook's words. */
const inRulebook = (books: readonly Map<number, string[]>[], name: string): boolean =>
  textProblem(name, 'a team name', TEAM_NAME_MAX) === null &&
  books.some((pages) => [...pages.values()].some((sentences) => hasName(sentences.join(' '), name)));

/**
 * The scoring rules. A count-specific rule keeps counts within 1..COUNT_MAX and the setup card's;
 * none left drops it.
 */
export function scoringCard(
  answer: ScoringAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
  setupCounts: readonly number[] | null,
): ScoringCardBody | null {
  const rules: RuleCard[] = [];
  for (const rule of answer.rules) {
    const { trimmed, sources, problem } = checkedLine(books, rule.text, rule.sources, rule.counts);
    const own = ownCounts(rule.counts, setupCounts);
    const reason = problem ?? ruleProblem(own, trimmed);
    const why = reason ?? (rules.length >= RULES_MAX ? pastLimit(RULES_MAX) : null);
    if (why) {
      dropped.push({ kind: 'scoring', text: trimmed, reason: why });
      continue;
    }
    // Every way the game ends keeps its outcome.
    rules.push({
      id: `r${rules.length + 1}`,
      text: trimmed,
      counts: own,
      outcome: rule.outcome,
      sources,
    });
  }
  return rules.length === 0 ? null : { rules };
}

/**
 * How to play lines, checked like scoring rules (quote, closed `**n**`, setup counts), in
 * section order, then Claude's.
 */
export function howtoCard(
  answer: HowtoAnswer,
  books: readonly Map<number, string[]>[],
  dropped: Dropped[],
  setupCounts: readonly number[] | null,
): HowtoCardBody | null {
  const kept = answer.lines.flatMap((line): Omit<HowtoLineCard, 'id'>[] => {
    const { trimmed, sources, problem } = checkedLine(books, line.text, line.sources, line.counts);
    const own = ownCounts(line.counts, setupCounts);
    const reason = problem ?? ruleProblem(own, trimmed);
    if (reason) {
      dropped.push({ kind: 'howto', text: trimmed, reason });
      return [];
    }
    // A phase heads turn lines, and is a forgotten rule's topic. A bad name is left off, not the line.
    const named = line.phase?.trim() ?? '';
    const headed = line.section === 'turn' || line.section === 'forget';
    const phase = headed && textProblem(named, 'the phase', PHASE_MAX) === null ? named : null;
    return [{ section: line.section, phase, text: trimmed, counts: own, level: line.level, sources }];
  });
  const ordered = HOWTO_SECTIONS.flatMap((section) => kept.filter((l) => l.section === section));
  for (const late of ordered.slice(HOWTO_MAX))
    dropped.push({ kind: 'howto', text: late.text, reason: pastLimit(HOWTO_MAX) });
  const lines = ordered.slice(0, HOWTO_MAX).map((l, i) => ({ id: `h${i + 1}`, ...l }));
  return lines.length === 0 ? null : { lines };
}

/** The label of a team game's turns, or its default when Claude gave none that reads. */
export const teamsLabel = (label: string): string => {
  const trimmed = label.trim();
  return textProblem(trimmed, 'the turns label', 40) === null ? trimmed : 'Turns each';
};

/** The two team names, or null for Team 1 and Team 2. */
export function teamNames(names: readonly string[]): [string, string] | null {
  const [a, b] = names.map((n) => n.trim());
  return names.length === 2 &&
    textProblem(must(a), 'a team name', 40) === null &&
    textProblem(must(b), 'a team name', 40) === null &&
    a !== b
    ? [must(a), must(b)]
    : null;
}
