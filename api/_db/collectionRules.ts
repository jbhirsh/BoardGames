// What the collection (data/seed.json's `collection`, #290's part 4) must
// hold, and what its files must be:
// the rules src/__tests__/gamesData.test.ts and gamesAssets.test.ts checked
// on the collection while it was compiled in, which nothing else notices when they break (a card
// whose players or time disagree with its filters, a rules page with no
// PDF, a rules assistant with no text to read). The committed seed is held
// to them in CI (collectionRules.test.ts), and the one-off import that put
// it in production (run by hand, not in the repo) held it to them first.
//
// The seed is in the games query's answer shape (CollectionGame below),
// so e2e stubs it as it is, and only the rows it was imported as differ. The
// collection's group has no CHECK on its column (schema.ts says why), so
// it is held to COLLECTION_GROUPS here.
//
// Imports nothing of the app's own: a script run with plain Node (as the
// import was) doesn't resolve the API's `./x.js` imports to their `.ts`
// files. So what it needs from the API (the keyword ids, the slug shape) is
// passed in.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/** A collection game's group, which the group sort and its headings read. */
export const COLLECTION_GROUPS = ['social', 'word', 'party', 'strat', 'coop'] as const;

/**
 * What a game inside another one is (schema.ts's SUB_GAME_KINDS, written
 * twice as neither file may import the other; a test keeps them equal).
 */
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

const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number);

/** A check that adds `label: what` to `problems` when it fails, and answers whether it held. */
const checker =
  (problems: string[], label: string) =>
  (ok: boolean, what: string): boolean => {
    if (!ok) problems.push(`${label}: ${what}`);
    return ok;
  };

/**
 * A table states its players and time twice, as the card's words
 * (`players`, `dur`) and as the filters' numbers, and nothing else notices
 * when the two drift.
 */
function tableProblems(t: Table, label: string): string[] {
  const problems: string[] = [];
  const say = checker(problems, label);
  say(t.minPlayers > 0, 'the fewest players is at least 1');
  say(t.maxPlayers >= t.minPlayers, 'the most players is at least the fewest');
  say(t.minutes > 0, 'its minutes are above 0');
  // The card's time ends at `minutes`, the number the sorts and filters use.
  if (say(/^\d+(–\d+)? (min|hrs?)$/.test(t.dur), `its time "${t.dur}" reads like "30–45 min" or "2–4 hrs"`)) {
    const top = numbers(t.dur).at(-1)!;
    say((t.dur.endsWith('min') ? top : top * 60) === t.minutes, `its time "${t.dur}" ends at its minutes`);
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
  // A game on its way is listed under Coming Soon, apart, until it comes.
  // The seed's games say when; a game the owner moves on the site (#375) may
  // leave the date out, so only the seed is held to this, not the database.
  say((g.status === 'ARRIVING') === (g.arriving !== null), 'is ARRIVING exactly when it says when it arrives');
  // The card shows the box's whole range, so a top count above the most
  // must come from a game inside it (Catan is 3–4, 3–6 with its extension).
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
  // Only a game on its way may come without a rulebook yet, and then with
  // none at all: further ones need its own first tab to hang off. (A game the
  // owner moves on the site, #375, has none on the shelf too: its Rules
  // button searches the web. Only the seed is held to this.)
  if (!g.rulebooks.some((r) => r.sub === null && r.slug === null)) {
    say(g.status === 'ARRIVING', 'is on the shelf without a rulebook');
    say(g.rulebooks.length === 0, 'has further rulebooks but none of its own');
  }

  for (const s of g.subgames) {
    const sub = `${g.id}/${s.slug}`;
    problems.push(...tableProblems(s, sub), ...writeUpProblems(s.detail, sub));
    const saySub = checker(problems, sub);
    saySub(numbers(s.players).at(-1) === s.maxPlayers, `its players "${s.players}" end at its most`);
    // A deck's games and a version are played alone; an add-on is learned
    // on top of its game, so it has no difficulty of its own.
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

/**
 * Each rulebook's PDF in public/rules and its text in rules-text, and each
 * game's box art, under `root` (the repo's checkout). The text is what the
 * rules assistant reads, so it must have something in it, with each page
 * marked "[Page N]" in order (the chat links its citations to them). Every
 * file in those two folders names a rulebook, which catches a renamed one
 * that left its old files behind.
 */
function fileProblems(collection: CollectionGame[], root: string): string[] {
  const problems: string[] = [];
  const pdfs = join(root, 'public', 'rules');
  const texts = join(root, 'rules-text');
  const keys = new Set<string>();
  for (const g of collection) {
    if (!existsSync(join(root, 'public', g.image))) problems.push(`${g.id}: its box art ${g.image} is missing`);
    for (const { key } of g.rulebooks) {
      keys.add(key);
      if (!existsSync(join(pdfs, `${key}.pdf`))) problems.push(`rulebook ${key}: public/rules/${key}.pdf is missing`);
      const text = join(texts, `${key}.txt`);
      if (!existsSync(text) || statSync(text).size === 0)
        problems.push(`rulebook ${key}: rules-text/${key}.txt is empty or missing`);
    }
  }
  const orphans = (dir: string, ext: string) =>
    readdirSync(dir).filter((f) => f.endsWith(ext) && !keys.has(f.slice(0, -ext.length)));
  for (const f of orphans(pdfs, '.pdf')) problems.push(`public/rules/${f} is no rulebook's`);
  for (const f of orphans(texts, '.txt')) problems.push(`rules-text/${f} is no rulebook's`);
  for (const f of readdirSync(texts).filter((f) => f.endsWith('.txt'))) {
    const text = readFileSync(join(texts, f), 'utf8');
    const pages = [...text.matchAll(/^\[Page (\d+)\]$/gm)].map((m) => Number(m[1]));
    if (!text.startsWith('[Page 1]\n') || pages.some((p, i) => p !== i + 1)) {
      problems.push(`rules-text/${f}: its pages aren't marked [Page 1], [Page 2], … in order from its start`);
    }
  }
  return problems;
}

/**
 * The seed's collection (`raw`, as read from data/seed.json), checked
 * against every rule above with its files under `root`, or an error
 * listing each rule it breaks, one per line.
 */
export function checkedCollection(raw: unknown, known: Known, root: string): CollectionGame[] {
  const parsed = z.array(game).safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.') || '(collection)'}: ${i.message}`);
    throw new Error(`the seed's collection isn't in the answer's shape:\n${lines.join('\n')}`);
  }
  const collection = parsed.data;
  const problems = [
    ...collection.flatMap((g) => gameProblems(g, known)),
    ...acrossProblems(collection),
    ...fileProblems(collection, root),
  ];
  if (problems.length > 0) {
    throw new Error(`the seed's collection breaks its rules:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  }
  return collection;
}
