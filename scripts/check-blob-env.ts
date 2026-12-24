// Fails a Vercel production or preview build with a missing or misshapen Blob
// token (#384). Otherwise the site would silently show no rulebooks or box art.
// Runs after build and sign-in check.
//
//   BLOB_READ_WRITE_TOKEN  vercel_blob_rw_<store id>_<secret>, set for
//                          production and preview (the store is connected to both)
//
// Never prints the token.

import { pathToFileURL } from 'node:url';
import { blobBaseUrl } from '../api/_lib/blobFiles.ts';

export type Env = Record<string, string | undefined>;

// api/_lib/blobFiles.ts reads the store address from the token. Without one, the games answer names no files.
// Off Vercel and in development nothing is checked.
/** One sentence on this build's token problem, or none if fine or not a deploy. */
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
