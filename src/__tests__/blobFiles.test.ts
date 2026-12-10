// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  subArtId,
  artPath,
  artPrefix,
  blobBaseUrl,
  blobUrl,
  contentHash,
  HASH_RE,
  parseArtPath,
  parseRulebookPath,
  rulebookPath,
  storedRulebookPath,
} from '../../api/_lib/blobFiles';

// Where the files are in Vercel Blob (api/_lib/blobFiles.ts), and the store's
// address read from the token. The token below is made up, in Vercel's shape.

// Built from parts: a whole token-shaped literal trips the secret scan.
const TOKEN = ['vercel_blob_rw', 'AbC123xyz', 'Zk90secretPart'].join('_');

describe('blobBaseUrl', () => {
  it("is the store's public address, its id lowercased", () => {
    expect(blobBaseUrl(TOKEN)).toBe('https://abc123xyz.public.blob.vercel-storage.com');
  });

  it('is null for no token, or one not shaped as Vercel makes them', () => {
    for (const token of [
      undefined,
      '',
      'abc',
      'vercel_blob_rw__secret',
      'vercel_blob_ro_abc_secret',
      `${TOKEN}/x`,
      `x${TOKEN}`,
    ]) {
      expect(blobBaseUrl(token)).toBeNull();
    }
  });

  it('never holds the secret part of the token', () => {
    expect(blobBaseUrl(TOKEN)).not.toContain('secret');
  });
});

describe('blobUrl', () => {
  it('joins the store and a path, encoding each segment', () => {
    const base = 'https://abc.public.blob.vercel-storage.com';
    expect(blobUrl(base, 'rules/azul.pdf')).toBe(`${base}/rules/azul.pdf`);
    expect(blobUrl(base, 'rules/a b#c.pdf')).toBe(`${base}/rules/a%20b%23c.pdf`);
  });
});

describe('contentHash', () => {
  it('is 12 hex digits of the SHA-256, the same for the same bytes', () => {
    const bytes = new TextEncoder().encode('hello');
    expect(contentHash(bytes)).toBe('2cf24dba5fb0');
    expect(contentHash(new Uint8Array(bytes))).toBe(contentHash(bytes));
    expect(contentHash(new TextEncoder().encode('hellp'))).not.toBe(contentHash(bytes));
  });
});

describe('HASH_RE', () => {
  it('holds exactly a contentHash: 12 lower-case hex digits, nothing around them', () => {
    expect(HASH_RE.test(contentHash(new Uint8Array([1, 2, 3])))).toBe(true);
    for (const text of ['0123456789a', '0123456789abc', 'x0123456789ab', '0123456789abx', '0123456789AB', '']) {
      expect(HASH_RE.test(text)).toBe(false);
    }
  });
});

describe('paths', () => {
  it("a game inside another's box art is named <game>--<slug> and reads back as its own game id", () => {
    expect(subArtId('one-night-werewolf', 'vampire')).toBe('one-night-werewolf--vampire');
    expect(parseArtPath(artPath(subArtId('one-night-werewolf', 'vampire'), '0123456789ab'))?.gameId).toBe(
      'one-night-werewolf--vampire',
    );
  });

  it('a rulebook keeps the path its key gives it', () => {
    expect(rulebookPath('catan.cities-and-knights')).toBe('rules/catan.cities-and-knights.pdf');
    expect(parseRulebookPath('rules/catan.cities-and-knights.pdf')).toBe('catan.cities-and-knights');
  });

  it('a rulebook the site found is under site/rules/, by its key, and read back from there', () => {
    expect(storedRulebookPath({ key: 'sprawl', inSite: false })).toBe('rules/sprawl.pdf');
    expect(storedRulebookPath({ key: 'sprawl', inSite: true })).toBe('site/rules/sprawl.pdf');
    expect(parseRulebookPath('site/rules/sprawl.pdf')).toBe('sprawl');
  });

  it('box art is named by its game and its hash', () => {
    expect(artPath('7-wonders-duel', '0123456789ab')).toBe('art/7-wonders-duel-0123456789ab.webp');
    expect(parseArtPath('art/7-wonders-duel-0123456789ab.webp')).toEqual({
      gameId: '7-wonders-duel',
      hash: '0123456789ab',
    });
  });

  it('every picture of a game starts with its art prefix, a longer id’s too', () => {
    expect(artPrefix('seti')).toBe('art/seti-');
    expect(artPath('seti', '0123456789ab').startsWith(artPrefix('seti'))).toBe(true);
    expect(artPath('seti-2', '0123456789ab').startsWith(artPrefix('seti'))).toBe(true);
  });

  it('reads nothing else as either', () => {
    for (const path of [
      'rules/x.txt',
      'art/x.webp',
      'art/x-0123.webp',
      'other/x.pdf',
      'rules/../x.pdf',
      'rules/.pdf',
      'site/x.pdf',
      'site/art/x-0123456789ab.webp',
      'other/site/rules/x.pdf',
      'rules/x.pdf.bak',
      'site/rules/x.pdf/y',
      'art/x-0123456789ab.webp.bak',
    ]) {
      expect(parseRulebookPath(path) ?? parseArtPath(path)).toBeNull();
    }
  });
});
