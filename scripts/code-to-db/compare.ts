// Where a converted card reads differently from the code card it came from, once both go through the
// page's own readers (setupCardOf, ruleLinesOf, teamRulesOf). Each difference says why, where the
// conversion's notes or a decision of the plan explain it; an unexplained one is a bug in convert.ts.

import { countMatters } from '../../src/data/setup';
import { readCard, ruleLinesOf, setupCardOf, teamRulesOf, type CalculatorJson } from '../../src/data/gameCards';
import { TEAM_GAMES, scorePadFor, type RuleLine } from '../../src/data/scoreCalculators';
import type { SetupCard, SetupLine } from '../../src/data/setupTypes';
import { codeRules, codeSetup, variantsOf, words, type Converted, type Key } from './convert';
import type { ScoringJson, SetupCardJson } from '../../src/data/gameCards';

export interface Difference {
  at: string;
  field: string;
  code: unknown;
  stored: unknown;
  /** Why it differs, or null when nothing says it should. */
  why: string | null;
}

/** The tab the page would name the part's card by: a card whose lines cite their own tab. */
export function tabOf(key: Key, card: SetupCard): { slug: string; label: string } | undefined {
  const own = key.part && variantsOf(card).some((v) => card.lines(v.n, v.experienced).some((l) => l.part === key.part));
  return own ? { slug: key.part, label: key.part } : undefined;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const cites = (l: SetupLine | RuleLine) => ({
  page: l.page,
  quote: l.quote,
  part: l.part,
  more: l.more,
});

export function compareSetup(key: Key, converted: Converted<SetupCardJson>): Difference[] {
  const code = codeSetup(key);
  const read = readCard('setup', JSON.stringify(converted.card)) as SetupCardJson | null;
  if (!read) return [{ at: 'card', field: 'shape', code: 'a card', stored: 'unreadable', why: null }];
  const stored = setupCardOf(read, tabOf(key, code));
  const noted = (what: string, at?: string) => converted.notes.some((n) => n.what === what && (!at || n.at === at));
  const out: Difference[] = [];
  const add = (at: string, field: string, a: unknown, b: unknown, why: string | null) => {
    if (!same(a, b)) out.push({ at, field, code: a, stored: b, why });
  };
  add('card', 'counts', [...code.counts], [...stored.counts], null);
  add('card', 'levels', !!code.levels, !!stored.levels, null);
  add('card', 'count picker shown', countMatters(code), countMatters(stored), null);
  add(
    'card',
    'opens asking for a count',
    !!code.asks,
    !!stored.asks,
    stored.asks ? 'decided: asks is automatic' : null,
  );
  for (const { n, experienced } of variantsOf(code)) {
    const at = `${n} players${experienced ? ', experienced' : ''}`;
    const mine = code.lines(n, experienced);
    const theirs = stored.lines(n, experienced);
    const extra = theirs.some((l) => l.id === 'pick-first') && !mine.some((l) => l.id === 'pick-first');
    add(
      at,
      'line ids in order',
      mine.map((l) => l.id),
      theirs.map((l) => l.id),
      extra &&
        noted('names no starter') &&
        same(
          mine.map((l) => l.id),
          theirs.map((l) => l.id).slice(0, -1),
        )
        ? 'names no starter'
        : null,
    );
    for (const l of mine) {
      const t = theirs.find((x) => x.id === l.id);
      if (!t) continue;
      add(`${at}: ${l.id}`, 'words', words(l), words(t), null);
      add(
        `${at}: ${l.id}`,
        'blue numbers',
        l.text,
        t.text,
        words(l) === words(t) && code.counts.length === 1 ? 'a card for one count has no blue number' : null,
      );
      add(
        `${at}: ${l.id}`,
        'source',
        cites(l),
        cites(t),
        noted('cites another rulebook tab', l.id)
          ? 'cites another rulebook tab'
          : noted('cites a page without a quote', l.id)
            ? 'cites a page without a quote'
            : null,
      );
    }
  }
  return out;
}

export function compareScoring(key: Key, converted: Converted<ScoringJson>): Difference[] {
  const { rules } = codeRules(key);
  const read = readCard('scoring', JSON.stringify(converted.card)) as ScoringJson | null;
  if (!read) return [{ at: 'card', field: 'shape', code: 'a card', stored: 'unreadable', why: null }];
  const stored = ruleLinesOf(read);
  const out: Difference[] = [];
  const add = (at: string, field: string, a: unknown, b: unknown, why: string | null) => {
    if (!same(a, b)) out.push({ at, field, code: a, stored: b, why });
  };
  add('card', 'rule count', rules.length, stored.length, null);
  rules.forEach(({ line, counts }, i) => {
    const at = `r${i + 1}`;
    const theirs = stored[i];
    if (!theirs) return;
    add(
      at,
      'words',
      line.text,
      theirs.text,
      counts
        ? 'a rule for some counts says which, and the page lists every count’s rule'
        : theirs.text === line.text.replaceAll('**', '')
          ? 'blue marks only what changes with the picker'
          : null,
    );
    const lost = converted.notes.some((n) => n.at === at);
    add(at, 'source', cites(line), cites(theirs), lost ? 'cites a page without a quote, or another tab' : null);
    add(at, 'ending', line.outcome ?? undefined, theirs.outcome, null);
  });
  return out;
}

/** The team pad's rules as the code has them and as the stored card gives them. */
export function compareTeams(key: Key, card: CalculatorJson): Difference[] {
  const pad = scorePadFor(key.game, key.part)!;
  if (pad.kind !== 'teams' || card.type !== 'teams') return [];
  const code = TEAM_GAMES[pad.game];
  const stored = teamRulesOf(card, code.name, code.rules);
  const kinds = (list: typeof code.kinds) => list.map((k) => [k.id, k.label, k.note, k.points, k.to]);
  const facts = (g: typeof code) => ({
    unit: g.unit,
    seconds: g.seconds,
    turns: g.turns,
    turnsLabel: g.turnsLabel,
    kinds: kinds(g.kinds),
    teamNames: g.teamNames,
    bands: g.bands,
    twoPlayer: g.twoPlayer && { turnsLabel: g.twoPlayer.turnsLabel, kinds: kinds(g.twoPlayer.kinds) },
  });
  const a = facts(code);
  const b = facts(stored);
  return (Object.keys(a) as (keyof typeof a)[])
    .filter((f) => !same(a[f], b[f]))
    .map((f) => ({ at: 'calculator', field: f, code: a[f], stored: b[f], why: null }));
}
