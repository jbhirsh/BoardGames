// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { blobTokenProblem, run } from './check-blob-env.ts';

// Built from parts: a whole token-shaped literal trips the secret scan.
const TOKEN = ['vercel_blob_rw', 'AbC123', 'secretPart9'].join('_');

describe('check-blob-env', () => {
  it('passes a production or preview build with a token that parses', () => {
    expect(run({ VERCEL_ENV: 'production', BLOB_READ_WRITE_TOKEN: TOKEN })).toBe(
      'check-blob-env: production has a Blob token.',
    );
    expect(run({ VERCEL_ENV: 'preview', BLOB_READ_WRITE_TOKEN: TOKEN })).toBe(
      'check-blob-env: preview has a Blob token.',
    );
  });

  it('fails a deploy with no token, naming where to connect the store', () => {
    for (const BLOB_READ_WRITE_TOKEN of [undefined, '']) {
      expect(() => run({ VERCEL_ENV: 'preview', BLOB_READ_WRITE_TOKEN })).toThrow(
        'BLOB_READ_WRITE_TOKEN is not set for preview: connect the Blob store to preview in the Vercel project',
      );
    }
  });

  it('fails a deploy whose token does not parse, without printing it', () => {
    for (const bad of ['abc', 'vercel_blob_ro_x_y', 'vercel_blob_rw__s', `${TOKEN} `]) {
      const problem = blobTokenProblem({ VERCEL_ENV: 'production', BLOB_READ_WRITE_TOKEN: bad });
      expect(problem).toMatch(/^BLOB_READ_WRITE_TOKEN for production isn't shaped as a Blob read-write token/);
      expect(problem).not.toContain(bad);
    }
  });

  it('checks nothing in development, off Vercel, or in an unknown environment', () => {
    for (const env of [
      {},
      { VERCEL_ENV: 'development' },
      { VERCEL: '1' },
      { VERCEL_ENV: 'staging', BLOB_READ_WRITE_TOKEN: 'x' },
    ]) {
      expect(blobTokenProblem(env)).toBeUndefined();
      expect(run(env)).toBe('check-blob-env: not a deploy.');
    }
  });
});
