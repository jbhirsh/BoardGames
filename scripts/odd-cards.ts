// Lists the odd drafts among stored cards (#517, api/_lib/cardOdd.ts): run it after a bulk Generate.
//
//   node scripts/odd-cards.ts rows.json
//
// `rows.json` is the rows of `game_cards` (status draft and approved alike) with their game's name,
// as the database's own pipeline answers them:
//
//   [{ "game": "Azul", "part": "", "kind": "scoring", "body": { … } }, …]
//
// It prints one block for each game and part with something odd, and exits 1 when any has. What a
// Generate left out is not stored, so only the response of the Generate itself lists those.
//
// Imports only what Node loads as it stands.

import { readFileSync } from 'node:fs';
import { oddDrafts } from '../api/_lib/cardOdd.ts';
import { DRAFT_KINDS, type Drafted } from '../api/_lib/cardDraft.ts';

export interface CardRow {
  game: string;
  part: string;
  kind: string;
  body: unknown;
}

/** The odd things about each game and part in `rows`, as printable blocks. */
export function oddBlocks(rows: readonly CardRow[]): string[] {
  const parts = new Map<string, Drafted['cards']>();
  for (const row of rows) {
    if (!(DRAFT_KINDS as readonly string[]).includes(row.kind)) continue;
    const key = row.part === '' ? row.game : `${row.game} (${row.part})`;
    parts.set(key, Object.assign(parts.get(key) ?? {}, { [row.kind]: row.body }));
  }
  return [...parts]
    .map(([name, cards]) => ({ name, odd: oddDrafts(cards, []) }))
    .filter(({ odd }) => odd.length > 0)
    .map(({ name, odd }) => [name, ...odd.map((o) => `  - ${o}`)].join('\n'));
}

/** What the command prints and exits with, for the rows file named on its command line. */
export function main(file: string | undefined, read: (file: string) => string): { out: string; code: number } {
  if (!file) return { out: 'usage: node scripts/odd-cards.ts rows.json', code: 2 };
  const blocks = oddBlocks(JSON.parse(read(file)) as CardRow[]);
  return blocks.length > 0 ? { out: blocks.join('\n\n'), code: 1 } : { out: 'No odd drafts.', code: 0 };
}

if (import.meta.main) {
  const { out, code } = main(process.argv[2], (file) => readFileSync(file, 'utf8'));
  (code === 2 ? console.error : console.log)(out);
  process.exitCode = code;
}
