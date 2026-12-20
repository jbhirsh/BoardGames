// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { artPath, contentHash } from '../api/_lib/blobFiles.ts';
import { fakeStore } from '../src/__tests__/helpers/blobStore.ts';
import { parseArgs, REPLACE_WARNING, STORE_LIMIT_BYTES, uploadFiles } from './upload-files.ts';

// The upload against an in-memory store and folders on disk.

const bytes = (s: string) => new TextEncoder().encode(s);
const hashOf = (s: string) => contentHash(bytes(s));

let dir: string;
let lines: string[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'upload-'));
  mkdirSync(join(dir, 'rules'));
  mkdirSync(join(dir, 'art', 'wishlist'), { recursive: true });
  lines = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const put = (rel: string, text: string) => writeFileSync(join(dir, rel), text);
const options = () => ({
  rulesDir: join(dir, 'rules'),
  artDir: join(dir, 'art'),
  log: (l: string) => void lines.push(l),
});

describe('uploadFiles', () => {
  it('puts each PDF at its key and each picture at its id and hash, with the right type and cache', async () => {
    put('rules/azul.pdf', 'azul pdf');
    put('rules/catan.cities-and-knights.pdf', 'ck pdf');
    put('art/azul.webp', 'azul art');
    put('art/wishlist/splendor.webp', 'splendor art');
    put('art/notes.txt', 'not a picture');
    const store = fakeStore();

    const written = await uploadFiles(store, options());

    expect(written.sort()).toEqual(
      [
        'rules/azul.pdf',
        'rules/catan.cities-and-knights.pdf',
        artPath('azul', hashOf('azul art')),
        artPath('splendor', hashOf('splendor art')),
      ].sort(),
    );
    expect(store.writes.find((w) => w.path === 'rules/azul.pdf')).toEqual({
      path: 'rules/azul.pdf',
      replace: false,
      contentType: 'application/pdf',
      maxAge: 300,
    });
    expect(store.writes.find((w) => w.path.startsWith('art/azul'))).toMatchObject({
      contentType: 'image/webp',
      maxAge: 31_536_000,
    });
  });

  it('says nothing of replacing when nothing is overwritten, even with --replace', async () => {
    put('rules/azul.pdf', 'azul pdf');
    await uploadFiles(fakeStore(), { ...options(), replace: true });
    expect(lines).not.toContain(REPLACE_WARNING);
  });

  it('leaves what the store already has, so a second run writes nothing', async () => {
    put('rules/azul.pdf', 'azul pdf');
    put('art/azul.webp', 'azul art');
    const store = fakeStore();
    await uploadFiles(store, options());
    store.writes.length = 0;

    expect(await uploadFiles(store, options())).toEqual([]);
    expect(store.writes).toEqual([]);
    expect(lines).toContain('rules/azul.pdf: already there');
    expect(lines).toContain(`${artPath('azul', hashOf('azul art'))}: already there`);
  });

  it('refuses a rulebook whose bytes differ, naming it, and writes nothing at all, unless told to replace it', async () => {
    put('rules/azul.pdf', 'new azul');
    put('rules/catan.pdf', 'catan');
    put('art/azul.webp', 'azul art');
    const store = fakeStore({ 'rules/azul.pdf': 'old azul' });

    await expect(uploadFiles(store, options())).rejects.toThrow(
      /nothing was uploaded:\n {2}rules\/azul\.pdf: the store holds a different file; pass --replace/,
    );
    expect(store.writes).toEqual([]);

    expect(await uploadFiles(store, { ...options(), replace: true })).toContain('rules/azul.pdf');
    expect(store.writes.find((w) => w.path === 'rules/azul.pdf')?.replace).toBe(true);
    expect(store.writes.find((w) => w.path === 'rules/catan.pdf')?.replace).toBe(false);
    // And says what that does to the live site, and the follow-up.
    expect(lines).toContain(REPLACE_WARNING);
    expect(REPLACE_WARNING).toMatch(/live site serves at once.*`index files` for production .* straight away/);
    expect(new TextDecoder().decode(store.files.get('rules/azul.pdf')!.bytes)).toBe('new azul');
  });

  it('keeps the collection’s picture when the wishlist’s folder has another for the same game', async () => {
    put('art/catan.webp', 'collection catan');
    put('art/wishlist/catan.webp', 'wishlist catan');
    put('art/wishlist/dup.webp', 'dup');
    put('art/dup.webp', 'dup');
    const store = fakeStore();

    const written = await uploadFiles(store, options());

    expect(written.sort()).toEqual(
      [artPath('catan', hashOf('collection catan')), artPath('dup', hashOf('dup'))].sort(),
    );
    expect(lines).toContain('catan.webp: a different picture from the one already taken for catan; kept the first');
    expect(lines).toContain('dup.webp: the same picture as the one already taken for dup; once');
  });

  it('names a file it cannot make a path of', async () => {
    put('rules/.hidden.pdf', 'x');
    await expect(uploadFiles(fakeStore(), options())).rejects.toThrow(".hidden.pdf isn't named for a rulebook");
    rmSync(join(dir, 'rules', '.hidden.pdf'));
    put('art/Not An Id.webp', 'x');
    await expect(uploadFiles(fakeStore(), options())).rejects.toThrow("Not An Id.webp isn't named for a game");
  });

  it('takes a missing folder as empty, and no folder as a mistake', async () => {
    expect(await uploadFiles(fakeStore(), { rulesDir: join(dir, 'nowhere'), log: () => {} })).toEqual([]);
    expect(await uploadFiles(fakeStore(), {})).toEqual([]);
  });
});

describe('uploadFiles without downloading the store’s copy', () => {
  /** A store counting what it is asked to read. */
  const counting = (files: Record<string, string>) => {
    const store = fakeStore(files);
    const reads: string[] = [];
    const read = store.read;
    store.read = (f) => (reads.push(f.path), read(f));
    return { store, reads };
  };

  it('tells a different size apart without reading', async () => {
    put('rules/azul.pdf', 'azul pdf, new edition');
    const { store, reads } = counting({ 'rules/azul.pdf': 'azul pdf' });

    await expect(uploadFiles(store, options())).rejects.toThrow('the store holds a different file');
    expect(reads).toEqual([]);
  });

  it('compares the same size with the hash the database records, and reads nothing', async () => {
    put('rules/azul.pdf', 'azul pdf');
    put('rules/catan.pdf', 'catan 111');
    const { store, reads } = counting({ 'rules/azul.pdf': 'azul pdf', 'rules/catan.pdf': 'catan 222' });
    const recorded = new Map([
      ['rules/azul.pdf', { size: 8, hash: hashOf('azul pdf') }],
      ['rules/catan.pdf', { size: 9, hash: hashOf('catan 222') }],
    ]);

    await expect(uploadFiles(store, { ...options(), recorded })).rejects.toThrow('rules/catan.pdf: the store holds');
    expect(lines).toContain('rules/azul.pdf: already there');
    expect(reads).toEqual([]);
  });

  it('reads the store’s copy only where the same size has no recorded hash', async () => {
    put('rules/azul.pdf', 'azul pdf');
    const { store, reads } = counting({ 'rules/azul.pdf': 'azul pdf' });

    expect(await uploadFiles(store, options())).toEqual([]);
    expect(reads).toEqual(['rules/azul.pdf']);
  });

  it('refuses a run that would take the store past its limit, and writes nothing', async () => {
    put('rules/azul.pdf', 'azul pdf');
    const store = fakeStore({ 'rules/big.pdf': new Uint8Array(STORE_LIMIT_BYTES) });

    await expect(uploadFiles(store, options())).rejects.toThrow('past 900 MB');
    expect(store.writes).toEqual([]);
  });
});

describe('parseArgs', () => {
  it('reads the database to compare with', () => {
    expect(parseArgs(['--rules', 'r', '--db', 'production']).db).toBe('production');
    expect(() => parseArgs(['--rules', 'r', '--db', 'staging'])).toThrow('--db needs preview or production');
  });

  it('reads the folders and the flag', () => {
    const options = parseArgs(['--rules', 'r', '--art', 'a', '--replace']);
    expect([options.rulesDir?.endsWith('/r'), options.artDir?.endsWith('/a'), options.replace]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('refuses a missing folder, an unknown flag, and no folder at all', () => {
    expect(() => parseArgs(['--rules'])).toThrow('--rules needs a folder');
    expect(() => parseArgs(['--rules', '--art', 'a'])).toThrow('--rules needs a folder');
    expect(() => parseArgs(['--force'])).toThrow('unknown argument "--force"');
    expect(() => parseArgs([])).toThrow('name a folder');
  });
});
