// Fills the score sheets' picture library (score_pictures) from test-fixtures/score-pictures.json:
//
//   npm run score-pictures -- preview|production [--replace]
//
// Safe to run again: it adds what is missing, and only names a picture that differs. `--replace`
// takes the file's. It deletes nothing, and refuses the lot if one picture isn't safe.

import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { scorePictures } from '../api/_db/schema.ts';
import { isSafePicture } from '../api/_lib/scorePicture.ts';
import { SCORE_PICTURES } from '../test-fixtures/scorePictures.ts';
import { openFor } from './db.ts';

type Picture = typeof scorePictures.$inferSelect;

/** What a run did, by picture name. */
export interface Filled {
  added: string[];
  replaced: string[];
  /** In the database already, and not the file's. */
  kept: string[];
}

export async function fillPictures(
  db: LibSQLDatabase,
  pictures: readonly Picture[] = SCORE_PICTURES,
  replace = false,
): Promise<Filled> {
  const unsafe = pictures.filter((p) => ![p.image, p.dark ?? p.image].every(isSafePicture)).map((p) => p.name);
  if (unsafe.length > 0) throw new Error(`score-pictures: not safe to save, so nothing was: ${unsafe.join(', ')}`);
  const saved = new Map((await db.select().from(scorePictures)).map((p) => [p.name, p]));
  const added = pictures.filter((p) => !saved.has(p.name));
  const differ = pictures.filter((p) => {
    const old = saved.get(p.name);
    return old && (old.image !== p.image || old.dark !== p.dark || old.framed !== p.framed);
  });
  const writes = replace ? [...added, ...differ] : added;
  if (writes.length > 0)
    await db
      .insert(scorePictures)
      .values(writes)
      .onConflictDoUpdate({
        target: scorePictures.name,
        set: { image: sql`excluded.image`, dark: sql`excluded.dark`, framed: sql`excluded.framed` },
      });
  const names = (list: readonly Picture[]) => list.map((p) => p.name);
  return { added: names(added), replaced: names(replace ? differ : []), kept: names(replace ? [] : differ) };
}

export async function run(env: Record<string, string | undefined>, args: string[]): Promise<string> {
  const replace = args.includes('--replace');
  const [name, ...rest] = args.filter((a) => a !== '--replace');
  if (rest.length > 0) throw new Error('usage: npm run score-pictures -- preview|production [--replace]');
  const { db, client } = await openFor(env, name);
  try {
    const { added, replaced, kept } = await fillPictures(db, SCORE_PICTURES, replace);
    const lines = [
      `score-pictures: ${added.length} added and ${replaced.length} replaced in ${name ?? 'DEV_DB_PATH'}.`,
    ];
    if (kept.length > 0)
      lines.push(`Left as they are, though the file's differ (--replace takes it): ${kept.join(', ')}`);
    return lines.join('\n');
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await run(process.env, process.argv.slice(2)));
}
