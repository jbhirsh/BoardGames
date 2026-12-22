// Runs BoardGames#575's conversion: every card written in code as a stored card in local files, what
// the stored shape cannot carry, every quote checked against the preview rulebook text, and how each
// compares with Generate's draft of it. Reads the databases; writes only to the folder it is given.
//
//   NODE_USE_ENV_PROXY=1 npx tsx scripts/code-to-db/run.ts <out-folder> <picks.jsonl>
//
// `picks.jsonl` is the owner's choices, the `picks` collection of the plan's page, one document a line.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { pagesOf, sourceProblem } from '../../api/_lib/cardDraft';
import { storedCard } from '../../api/_lib/storedCard';
import { sourceOf } from '../../api/_db/writeUpStore';
import type { Source } from '../../src/data/gameCards';
import { compareScoring, compareSetup, compareTeams, type Difference } from './compare';
import {
  codeSetup,
  convertCalculator,
  convertScoring,
  convertSetup,
  keyName,
  padKeys,
  scoringKeys,
  setupKeys,
  variantsOf,
  type BookOf,
  type Converted,
  type Key,
} from './convert';

const HOSTS = {
  preview: 'boardgames-preview-vercel-icfg-fwnp4f4ps1mnl8jpl96tb57b.aws-us-east-1.turso.io',
  production: 'boardgames-production-vercel-icfg-fwnp4f4ps1mnl8jpl96tb57b.aws-us-east-1.turso.io',
};
type Env = keyof typeof HOSTS;
type Kind = 'setup' | 'scoring' | 'calculator';
type Obj = Record<string, unknown>;

const [out, picksFile] = process.argv.slice(2);
if (!out || !picksFile) throw new Error('usage: run.ts <out-folder> <picks.jsonl>');

const clientOf = (env: Env) => createClient({ url: `https://${HOSTS[env]}` });
const rowsOf = async (env: Env, sql: string) => (await clientOf(env).execute(sql)).rows as unknown as Obj[];
const db = drizzle(clientOf('preview'));

const games = new Map((await rowsOf('preview', 'select id, name from games')).map((r) => [String(r.id), r]));
const books = await rowsOf(
  'preview',
  'select b.game_id, b.slug, b.sub_slug, t.text from rulebooks b join rulebook_text t on t.key = b.key order by b.position',
);
const drafts = new Map<string, { env: Env; status: string; updatedAt: number; body: Obj }>();
for (const env of ['production', 'preview'] as const)
  for (const r of await rowsOf(env, 'select game_id, part, kind, status, updated_at, body from game_cards'))
    drafts.set(`${r.game_id}|${r.part}|${r.kind}`, {
      env,
      status: String(r.status),
      updatedAt: Number(r.updated_at),
      body: JSON.parse(String(r.body)) as Obj,
    });
const picks = new Map(
  readFileSync(picksFile, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { id: string; updatedAt: string; data: { choice?: string; note?: string } })
    .map((d) => [d.id, d]),
);

/** The rulebooks Generate reads for the card, in its order: book 1 first. */
async function booksFor(key: Key): Promise<string[]> {
  const src = await sourceOf(db, { id: key.game, name: '', players: null, dur: null, description: '' }, key.part);
  return src.rulebooks;
}

/** The real book numbers, for a source the page can open where the code line does (convert.ts's BookOf). */
function bookOfFor(key: Key, used: readonly string[]): BookOf {
  const rows = books.filter((b) => b.game_id === key.game);
  const numberOf = (row: Obj | undefined) => {
    const at = row ? used.indexOf(String(row.text)) : -1;
    return at < 0 ? undefined : at + 1;
  };
  const tabRow = (slug: string) => rows.find((b) => b.sub_slug === slug || (b.sub_slug === null && b.slug === slug));
  return (_, part) => {
    if (part !== undefined) return part === key.part ? numberOf(tabRow(part)) : undefined;
    const base = rows.find((b) => b.sub_slug === null && (!key.part || b.slug !== key.part));
    return numberOf(base) ?? numberOf(key.part ? tabRow(key.part) : undefined);
  };
}

interface Report {
  key: string;
  name: string;
  kind: Kind;
  pick: string;
  saveable: string;
  notes: Converted<unknown>['notes'];
  differences: Difference[];
  quotes: string[];
  draft: Obj | null;
}

const sourcesIn = (v: unknown): Source[] =>
  Array.isArray(v)
    ? v.flatMap(sourcesIn)
    : typeof v === 'object' && v !== null
      ? Object.entries(v as Obj).flatMap(([k, x]) => (k === 'sources' ? (x as Source[]) : sourcesIn(x)))
      : [];

const plainWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  );
/** Two quotes of one page that share most of the shorter one's words: the same rule, cited twice. */
function sameRule(a: Source, b: Source): boolean {
  if (a.page !== b.page || a.book !== b.book) return false;
  const [x, y] = [plainWords(a.quote), plainWords(b.quote)].sort((p, q) => p.size - q.size) as [
    Set<string>,
    Set<string>,
  ];
  return x.size > 0 && [...x].filter((w) => y.has(w)).length / x.size >= 0.7;
}

type Line = { id: string; sources: Source[] };
const linesOf = (body: Obj): Line[] => (body.lines ?? body.rules ?? []) as Line[];

/** Which code line ids Generate's draft keeps, carries under another id, or has no line for. */
function idsAgainst(kind: Kind, code: Obj, draft: Obj): Obj {
  const mine = [...new Map(linesOf(code).map((l) => [l.id, l])).values()];
  const theirs = linesOf(draft);
  const kept: string[] = [];
  const renamed: string[] = [];
  const unmatched: string[] = [];
  for (const l of mine) {
    if (theirs.some((t) => t.id === l.id)) kept.push(l.id);
    else {
      const match = theirs.find((t) => t.sources.some((s) => l.sources.some((o) => sameRule(s, o))));
      if (match) renamed.push(`${l.id} → ${match.id}`);
      else unmatched.push(l.id);
    }
  }
  return {
    codeLines: mine.length,
    draftLines: theirs.length,
    ...(kind === 'setup' ? { kept, renamed, unmatched } : {}),
  };
}

const CALCULATOR_FACTS = [
  'type',
  'target',
  'targetByCount',
  'rounds',
  'direction',
  'start',
  'negatives',
  'turnSeconds',
  'turns',
  'unit',
  'categories',
  'minPlayers',
  'maxPlayers',
];
const factsAgainst = (code: Obj, draft: Obj): Obj => ({
  differs: CALCULATOR_FACTS.filter((f) => JSON.stringify(code[f]) !== JSON.stringify(draft[f])).map(
    (f) => `${f}: code ${JSON.stringify(code[f])}, draft ${JSON.stringify(draft[f])}`,
  ),
});

mkdirSync(join(out, 'cards'), { recursive: true });
const reports: Report[] = [];

async function one<T extends object>(
  kind: Kind,
  key: Key,
  convert: (bookOf: BookOf) => Converted<T>,
  compare: (c: Converted<T>) => Difference[],
) {
  const used = await booksFor(key);
  const converted = convert(bookOfFor(key, used));
  const pages = used.map(pagesOf);
  const quotes = sourcesIn(converted.card).flatMap((s) => {
    const problem = sourceProblem(pages, s);
    return problem ? [`book ${s.book} p.${s.page} "${s.quote}": ${problem}`] : [];
  });
  const saved = storedCard(kind, converted.card);
  const draft = drafts.get(`${key.game}|${key.part}|${kind}`);
  const pickId = `${kind}--${key.game}--${key.part || 'game'}`;
  const pick = picks.get(pickId);
  writeFileSync(
    join(out, 'cards', `${keyName(key)}.${kind}.json`),
    `${JSON.stringify({ game: key.game, part: key.part, kind, body: converted.card }, null, 2)}\n`,
  );
  const otherBooks = draft && !key.part ? sourcesIn(draft.body).filter((s) => s.book > 1).length : 0;
  reports.push({
    key: keyName(key),
    name: `${String(games.get(key.game)?.name ?? key.game)}${key.part ? ` (${key.part})` : ''}`,
    kind,
    pick: pick?.data.choice ?? 'none',
    saveable: 'problem' in saved ? saved.problem : 'yes',
    notes: converted.notes,
    differences: compare(converted),
    quotes,
    draft: draft
      ? {
          env: draft.env,
          status: draft.status,
          changedSincePick: !!pick && draft.updatedAt > Date.parse(pick.updatedAt),
          citesOtherBooks: otherBooks,
          ...(kind === 'calculator'
            ? factsAgainst(converted.card as Obj, draft.body)
            : idsAgainst(kind, converted.card as Obj, draft.body)),
        }
      : null,
  });
}

for (const key of setupKeys())
  await one(
    'setup',
    key,
    (bookOf) => convertSetup(key, codeSetup(key), bookOf),
    (c) => compareSetup(key, c),
  );
for (const key of scoringKeys())
  await one(
    'scoring',
    key,
    (bookOf) => convertScoring(key, bookOf),
    (c) => compareScoring(key, c),
  );
for (const key of padKeys())
  await one(
    'calculator',
    key,
    () => convertCalculator(key),
    (c) => compareTeams(key, c.card),
  );

writeFileSync(join(out, 'report.json'), `${JSON.stringify(reports, null, 1)}\n`);

// The summary.
const list = (rows: string[]) => (rows.length ? rows.map((r) => `- ${r}`).join('\n') : '- none');
const byNote = new Map<string, Set<string>>();
for (const r of reports)
  for (const n of r.notes) byNote.set(n.what, (byNote.get(n.what) ?? new Set()).add(`${r.key} ${r.kind}`));
const unexplained = reports.flatMap((r) =>
  r.differences.filter((d) => d.why === null).map((d) => `${r.key} ${r.kind}, ${d.at}: ${d.field}`),
);
const setups = reports.filter((r) => r.kind === 'setup' && r.draft);
const sum = (f: (d: Obj) => number) => setups.reduce((n, r) => n + f(r.draft!), 0);
const customScreen = (key: string) =>
  ['7-wonders', 'dominion', 'ticket-to-ride', 'dungeon-crawler-carl-unstoppable'].includes(key);
const variants = setupKeys().reduce((n, k) => n + variantsOf(codeSetup(k)).length, 0);
const md = `# Code-written cards as stored cards (BoardGames#575, piece 1)

Written ${new Date().toISOString()} by scripts/code-to-db/run.ts. Nothing was written to either database.

## Converted

${list(
  (['setup', 'scoring', 'calculator'] as const).map((k) => {
    const of = reports.filter((r) => r.kind === k);
    return `${k}: ${of.length} cards, ${of.filter((r) => r.saveable === 'yes').length} can be saved as they are`;
  }),
)}
- setup cards were compared at ${variants} player count and level combinations
- unexplained differences: ${unexplained.length}

## What the stored shape cannot carry

${[...byNote].map(([what, keys]) => `### ${what} (${keys.size} cards)\n\n${list([...keys])}`).join('\n\n')}

## Cannot be saved as they are

${list(reports.filter((r) => r.saveable !== 'yes').map((r) => `${r.key} ${r.kind}: ${r.saveable}`))}

## Quotes not found in the preview rulebook text

${list(reports.flatMap((r) => r.quotes.map((q) => `${r.key} ${r.kind}: ${q}`)))}

## Against Generate's drafts

- Setup line ids: of ${sum((d) => Number(d.codeLines))} code ids, ${sum((d) => (d.kept as string[]).length)} are in the draft, ${sum((d) => (d.renamed as string[]).length)} have a draft line for the same rule under another id, and ${sum((d) => (d.unmatched as string[]).length)} have none. A visitor's tick is kept only for an id that stays.
- Drafts changed since they were picked: ${
  reports
    .filter((r) => r.draft?.changedSincePick)
    .map((r) => `${r.key} ${r.kind}`)
    .join(', ') || 'none'
}
- Not picked as generated, so the code’s words are what would be stored (the four custom screens’ calculators aside): ${
  reports
    .filter((r) => r.pick !== 'draft' && !(r.kind === 'calculator' && customScreen(r.key)))
    .map((r) => `${r.key} ${r.kind}`)
    .join(', ') || 'none'
}
- Cards with no draft: ${
  reports
    .filter((r) => !r.draft)
    .map((r) => `${r.key} ${r.kind}`)
    .join(', ') || 'none'
}
- Game cards whose draft cites a second rulebook, which the page opens in the game's first one:
${list(reports.filter((r) => Number(r.draft?.citesOtherBooks) > 0).map((r) => `${r.key} ${r.kind}: ${String(r.draft!.citesOtherBooks)} sources`))}

### Calculators that differ from their draft

${list(reports.filter((r) => r.kind === 'calculator' && !customScreen(r.key) && (r.draft?.differs as string[] | undefined)?.length).map((r) => `${r.key}: ${(r.draft!.differs as string[]).join('; ')}`))}
`;
writeFileSync(join(out, 'report.md'), md);
console.log(md);
if (unexplained.length) console.log(list(unexplained));
