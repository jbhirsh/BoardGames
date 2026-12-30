// What the collection (the fixture's `collection`, #290) must hold: rules that nothing else
// notices breaking. CI holds the seed to them (collectionRules.test.ts). Files are checked by
// scripts/index-files.ts (#384).
//
// Imports nothing of the app's own: plain Node scripts don't resolve `./x.js` to `.ts`. So needed
// values are passed in.

import { z } from 'zod';
import { must } from '../../shared/must.ts';

/** A collection game's group, which the group sort and its headings read. */
export const COLLECTION_GROUPS = ['social', 'word', 'party', 'strat', 'coop'] as const;

/** What a game inside another is (written twice with schema.ts; a test keeps them equal). */
export const SUB_GAME_KINDS = ['expansion', 'extension', 'version', 'card-game'] as const;

/** What the rules need to know that the API holds: its keyword ids and its slug shape. */
export interface Known {
  keywords: readonly string[];
  slug: RegExp;
}

const filled = z.string().refine((s) => s.trim() !== '', 'is blank');
const count = z.number().int();

// Rendered as text, so markup in it would show as written.
const plain = filled.refine((s) => !/<\/?[a-z][^>]*>|&[a-z]+;/i.test(s), 'holds markup');
const section = z.strictObject({ heading: plain, body: plain });
const houseRule = z.strictObject({ name: filled, text: filled });
const rulebook = z.strictObject({
  key: z.string(),
  sub: z.string().nullable(),
  slug: z.string().nullable(),
  label: filled.nullable(),
});

/** What a game and a game inside one both carry. */
const table = {
  name: filled,
  players: z.string(),
  minPlayers: count,
  maxPlayers: count,
  dur: z.string(),
  minutes: count,
  short: filled,
  video: filled,
  bggId: z.number().int().positive().nullable(),
};

const subGame = z.strictObject({
  slug: z.string(),
  kind: z.enum(SUB_GAME_KINDS),
  ...table,
  description: filled.nullable(),
  detail: z.array(section),
});

const game = z.strictObject({
  id: z.string(),
  status: z.enum(['OWNED', 'ARRIVING']),
  arriving: filled.nullable(),
  group: z.enum(COLLECTION_GROUPS),
  ...table,
  description: filled,
  keywords: z.array(z.string()),
  image: z.string().regex(/^\/images\/[a-z0-9.-]+\.webp$/, 'is not a box art file the site serves'),
  bggSummary: z.boolean(),
  detail: z.array(section),
  houseRules: z.array(houseRule),
  rulebooks: z.array(rulebook),
  subgames: z.array(subGame),
});

/** A collection game as the games query answers it and the seed holds it. */
export type CollectionGame = z.infer<typeof game>;
type SubGame = z.infer<typeof subGame>;
type Table = Pick<SubGame, 'players' | 'minPlayers' | 'maxPlayers' | 'dur' | 'minutes'>;

const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

/** A check that adds `label: what` to `problems` when it fails, and answers whether it held. */
const checker =
  (problems: string[], label: string) =>
  (ok: boolean, what: string): boolean => {
    if (!ok) problems.push(`${label}: ${what}`);
    return ok;
  };

/**
 * A table states players and time twice, as card words (`players`, `dur`) and filter numbers,
 * and nothing else notices drift.
 */
function tableProblems(t: Table, label: string): string[] {
  const problems: string[] = [];
  const say = checker(problems, label);
  say(t.minPlayers > 0, 'the fewest players is at least 1');
  say(t.maxPlayers >= t.minPlayers, 'the most players is at least the fewest');
  say(t.minutes > 0, 'its minutes are above 0');
  // The card's time ends at `minutes`, the number the sorts and filters use.
  // Minutes under an hour or off the half hour, hours otherwise (api/_lib/timeLabel.ts).
  if (
    say(
      /^\d+(\.\d+)?(–\d+(\.\d+)?)? (min|hrs?)$/.test(t.dur),
      `its time "${t.dur}" reads like "30–45 min" or "1.5 hrs"`,
    )
  ) {
    const inHours = /hrs?$/.test(t.dur);
    const nums = numbers(t.dur);
    say(Math.round(must(nums.at(-1)) * (inHours ? 60 : 1)) === t.minutes, `its time "${t.dur}" ends at its minutes`);
    // Minutes stay under an hour, and for times that aren't whole or half hours ("75 min").
    const staysInMinutes = must(nums[0]) < 60 || t.minutes % 30 !== 0 || (nums.length > 1 && must(nums[0]) % 30 !== 0);
    say(
      inHours ? must(nums[0]) >= 1 : staysInMinutes,
      `its time "${t.dur}" is in hours from an hour up, and in minutes below`,
    );
  }
  // The card's players start at the fewest; an open-ended count ("2+") is 99 at most.
  if (say(/^\d+(–\d+)?\+?$/.test(t.players), `its players "${t.players}" read like "2–4" or "2+"`)) {
    say(numbers(t.players)[0] === t.minPlayers, `its players "${t.players}" start at the fewest`);
    say(t.players.endsWith('+') === t.maxPlayers >= 99, `its players "${t.players}" end in + only for 99 or more`);
  }
  return problems;
}

/** A write-up's sections are named once each (each is already non-blank plain text). */
const writeUpProblems = (sections: { heading: string }[], label: string) =>
  new Set(sections.map((s) => s.heading)).size === sections.length ? [] : [`${label}: names a section twice`];

/**
 * What breaks section rules in a published write-up (api/_resolvers/writeUps.ts): non-blank
 * plain text, each heading once. Empty if fine.
 */
export function writeUpRuleProblems(raw: unknown): string[] {
  const parsed = z.array(section).safeParse(raw);
  if (!parsed.success) return parsed.error.issues.map((i) => `section ${i.path.join('.')}: ${i.message}`);
  return writeUpProblems(parsed.data, 'the write-up');
}

/** The key a rulebook's PDF and text take: the game's id, or <game>.<its slug or its game inside's>. */
const keyFor = (id: string, r: { sub: string | null; slug: string | null }) => {
  const own = r.slug ?? r.sub;
  return own === null ? id : `${id}.${own}`;
};

function gameProblems(g: CollectionGame, known: Known): string[] {
  const label = g.id;
  const problems = [...tableProblems(g, label), ...writeUpProblems(g.detail, label)];
  const say = checker(problems, label);
  say(known.slug.test(g.id), 'its id is lowercase letters, digits and dashes');
  // Coming Soon games say when. A game moved on the site (#375) may not, so only the seed is held
  // to this.
  say((g.status === 'ARRIVING') === (g.arriving !== null), 'is ARRIVING exactly when it says when it arrives');
  // The card shows the box's whole range. So a top above the most must come from a game
  // inside (Catan 3–4, 3–6 with extension).
  const top = Math.max(g.maxPlayers, ...g.subgames.map((s) => s.maxPlayers));
  if (g.maxPlayers < 99) say(numbers(g.players).at(-1) === top, `its players "${g.players}" end at its most`);
  say(g.keywords.length > 0, 'has a keyword');
  say(new Set(g.keywords).size === g.keywords.length, 'lists a keyword once');
  for (const k of g.keywords) say(known.keywords.includes(k), `"${k}" is a keyword the site knows`);
  say(g.detail.length > 0, 'has a write-up');
  say(new Set(g.houseRules.map((r) => r.name)).size === g.houseRules.length, 'names a house rule once');
  // A deck isn't played as such: its games carry the difficulty instead.
  const deck = g.subgames.length > 0 && g.subgames.every((s) => s.kind === 'card-game');
  if (deck) say(g.bggId === null, 'is a deck, with no BoardGameGeek id of its own');

  // Its further rulebooks and the games inside it share one set of tabs
  // and one rules-text namespace.
  const names = [...g.rulebooks.flatMap((r) => (r.slug === null ? [] : [r.slug])), ...g.subgames.map((s) => s.slug)];
  say(new Set(names).size === names.length, 'names each further rulebook and game inside it once');
  for (const n of names) say(known.slug.test(n), `"${n}" is lowercase letters, digits and dashes`);
  const subs = new Set(g.subgames.map((s) => s.slug));
  for (const r of g.rulebooks) {
    if (r.sub !== null) say(subs.has(r.sub), `rulebook ${r.key} is for a game inside it`);
    say(r.key === keyFor(g.id, r), `rulebook ${r.key} is named ${keyFor(g.id, r)}`);
    // A further rulebook's tab has no default name to fall back on.
    if (r.slug !== null) say(r.label !== null, `rulebook ${r.key} names its tab`);
  }
  // Only a coming game may lack rulebooks, and then all: further ones hang off its first tab.
  // Moved games (#375) have none; only the seed is held to this.
  if (!g.rulebooks.some((r) => r.sub === null && r.slug === null)) {
    say(g.status === 'ARRIVING', 'is on the shelf without a rulebook');
    say(g.rulebooks.length === 0, 'has further rulebooks but none of its own');
  }

  for (const s of g.subgames) {
    const sub = `${g.id}/${s.slug}`;
    problems.push(...tableProblems(s, sub), ...writeUpProblems(s.detail, sub));
    const saySub = checker(problems, sub);
    saySub(numbers(s.players).at(-1) === s.maxPlayers, `its players "${s.players}" end at its most`);
    // Decks' games and versions are played alone; add-ons are learned on top, so lack difficulty.
    if (s.kind !== 'card-game' && s.kind !== 'version')
      saySub(s.bggId === null, 'is an add-on, with no BoardGameGeek id');
  }
  return problems;
}

/** The rules across games: one id per game, one game per BoardGameGeek id. */
function acrossProblems(collection: CollectionGame[]): string[] {
  const problems: string[] = [];
  const once = (values: (string | number)[], what: string) => {
    const seen = new Set<string | number>();
    for (const v of values) {
      if (seen.has(v)) problems.push(`${what} ${v} is given twice`);
      seen.add(v);
    }
  };
  once(
    collection.map((g) => g.id),
    'the id',
  );
  // A copied id would give a game another's weight and awards.
  once(
    collection.flatMap((g) => [g, ...g.subgames]).flatMap((t) => (t.bggId === null ? [] : [t.bggId])),
    'BoardGameGeek id',
  );
  return problems;
}

/** The seed's collection `raw`, checked against every rule above, or an error listing each break. */
export function checkedCollection(raw: unknown, known: Known): CollectionGame[] {
  const parsed = z.array(game).safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.') || '(collection)'}: ${i.message}`);
    throw new Error(`the seed's collection isn't in the answer's shape:\n${lines.join('\n')}`);
  }
  const collection = parsed.data;
  const problems = [...collection.flatMap((g) => gameProblems(g, known)), ...acrossProblems(collection)];
  if (problems.length > 0) {
    throw new Error(`the seed's collection breaks its rules:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  }
  return collection;
}
