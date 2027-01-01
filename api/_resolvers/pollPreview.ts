// What a link preview reads of a poll (#291): its name and picture. vercel.json sends
// only preview fetchers here, so a friend's browser still gets poll.html. iMessage
// names itself facebookexternalhit and Twitterbot. No sign-in: the id is the capability.

import { and, eq, gt } from 'drizzle-orm';
import { pollImages, polls } from '../_db/schema.js';
import type { PollsDeps } from './polls.js';

/** The preview's page and picture paths, as they arrive. */
export const PREVIEW_PATH = /^\/poll\/([0-9a-f]{16})\/?(?:\?.*)?$/;
export const IMAGE_PATH = /^\/api\/poll-image\/([0-9a-f]{16})\.jpg(?:\?.*)?$/;

const DESCRIPTION = 'Vote on which games to play tonight.';

export interface PreviewAnswer {
  status: number;
  headers: Record<string, string>;
  body: string | Uint8Array;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The poll's picture, or a 404 where it has none. It never changes for an id, so it may be cached. */
export async function pollPicture(deps: PollsDeps, id: string): Promise<PreviewAnswer> {
  const db = await deps.db();
  const [row] = await db.select().from(pollImages).where(eq(pollImages.pollId, id));
  if (!row) return { status: 404, headers: { 'Content-Type': 'text/plain' }, body: 'No picture' };
  return {
    status: 200,
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=604800' },
    body: new Uint8Array(row.jpeg),
  };
}

/** The head a preview reads for an open poll; a closed or unknown one says what poll.html says. */
export async function pollPage(deps: PollsDeps, id: string, base: string): Promise<PreviewAnswer> {
  const db = await deps.db();
  const [[poll], [picture]] = await db.batch([
    db
      .select({ title: polls.title })
      .from(polls)
      .where(and(eq(polls.id, id), gt(polls.closesAt, (deps.now ?? Date.now)()))),
    db.select({ pollId: pollImages.pollId }).from(pollImages).where(eq(pollImages.pollId, id)),
  ]);
  const title = escape(poll?.title ?? 'Game Room Poll');
  const image = escape(poll && picture ? `${base}/api/poll-image/${id}.jpg` : `${base}/og-image.png`);
  const meta = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'The Game Room'],
    ['property', 'og:title', title],
    ['property', 'og:description', DESCRIPTION],
    ['property', 'og:image', image],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'robots', 'noindex'],
  ]
    .map(([key, name, content]) => `<meta ${key}="${name}" content="${content}">`)
    .join('');
  return {
    status: 200,
    // Never cached: the same address is the app's page to everyone else.
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'User-Agent' },
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${meta}</head><body></body></html>`,
  };
}
