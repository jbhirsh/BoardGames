// Fails a Vercel production or preview build whose Blob token is missing or
// isn't shaped as Vercel's are, rather than deploying a site that shows no
// rulebooks and no box art without a word (#384): the API reads the store's
// public address from BLOB_READ_WRITE_TOKEN (api/_lib/blobFiles.ts), and
// answers the games query with no files when it can't. vercel.json's
// buildCommand runs it after the build and the sign-in check. Off Vercel
// (a laptop, CI) and in development it checks nothing.
//
//   BLOB_READ_WRITE_TOKEN  vercel_blob_rw_<store id>_<secret>, set for
//                          production and preview (the store is connected to both)
//
// The token's value is never printed.

import { pathToFileURL } from 'node:url';
import { blobBaseUrl } from '../api/_lib/blobFiles.ts';

export type Env = Record<string, string | undefined>;

/** What's wrong with this build's Blob token, a sentence; none when all is well or it isn't a production or preview deploy. */
export function blobTokenProblem(env: Env): string | undefined {
  const deploy = env.VERCEL_ENV;
  if (deploy !== 'production' && deploy !== 'preview') return undefined;
  if (!env.BLOB_READ_WRITE_TOKEN) {
    return `BLOB_READ_WRITE_TOKEN is not set for ${deploy}: connect the Blob store to ${deploy} in the Vercel project, or the site has no rulebooks or box art`;
  }
  if (blobBaseUrl(env.BLOB_READ_WRITE_TOKEN) === null) {
    return `BLOB_READ_WRITE_TOKEN for ${deploy} isn't shaped as a Blob read-write token (vercel_blob_rw_<store id>_<secret>): check it in the Vercel project`;
  }
  return undefined;
}

/** The command: throws, naming what's wrong, or returns its log line. */
export function run(env: Env): string {
  const problem = blobTokenProblem(env);
  if (problem) throw new Error(problem);
  const deploy = env.VERCEL_ENV;
  return deploy === 'production' || deploy === 'preview'
    ? `check-blob-env: ${deploy} has a Blob token.`
    : 'check-blob-env: not a deploy.';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(run(process.env));
}
