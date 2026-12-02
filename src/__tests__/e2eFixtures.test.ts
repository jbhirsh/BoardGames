// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import seed from '../../test-fixtures/game-room.fixture.json';
import { contentHash } from '../../api/_lib/blobFiles';
import { artFile, artPath, rulebookFile, rulebookPath, servedAt } from '../../e2e/fixtures/files';
import { SAVE_ON_OPEN_BELOW } from '../utils/offline';

// The stand-ins the e2e suite serves for the files in Blob (e2e/fixtures/):
// that they are what the specs rely on, since the specs themselves run only
// in WebKit.

const KEYS = seed.collection.flatMap((g) => g.rulebooks.map((r) => r.key));

describe('the rulebook stand-ins', () => {
  it('are valid PDFs of the page counts the specs name, each hashed as the indexing run hashes a file', async () => {
    for (const [key, pages] of [
      ['catan', 16],
      ['catan.cities-and-knights', 20],
      ['azul', 6],
      ['ticket-to-ride', 4],
      ['ticket-to-ride.europe', 5],
      ['cranium', 8],
      ['hogwarts-battle', 3],
    ] as const) {
      const file = await rulebookFile(key);
      expect((await PDFDocument.load(file.bytes)).getPageCount(), key).toBe(pages);
      expect(file.hash).toBe(contentHash(file.bytes));
      expect(file.type).toBe('application/pdf');
    }
  });

  it('are over the 3 MB below which opening saves a rulebook, for the two large books the specs rely on, and under it for the rest', async () => {
    for (const key of KEYS) {
      const { bytes } = await rulebookFile(key);
      expect(bytes.length >= SAVE_ON_OPEN_BELOW, key).toBe(key === 'catan' || key === 'ticket-to-ride');
    }
  });

  it("keep Cranium's pages tall, short and wide, and Catan's 594 points wide, as the specs measure them", async () => {
    const sizes = async (key: string) =>
      (await PDFDocument.load((await rulebookFile(key)).bytes)).getPages().map((p) => p.getSize());
    const cranium = await sizes('cranium');
    expect(cranium[0].height).toBeGreaterThan(cranium[0].width);
    expect(cranium[2].width).toBeGreaterThan(cranium[2].height);
    expect((await sizes('catan')).every((s) => Math.round(s.width) === 594)).toBe(true);
  });

  it('are served at the store’s paths, and only there', async () => {
    expect(await servedAt(rulebookPath('azul'))).toEqual(await rulebookFile('azul'));
    expect(await servedAt(artPath('azul'))).toEqual(artFile('azul'));
    for (const path of [
      '/rules/azul.txt',
      '/rules/a/b.pdf',
      '/art/azul.webp',
      '/art/Azul-0123456789ab.webp',
      '/',
      '/index.html',
    ]) {
      expect(await servedAt(path), path).toBeNull();
    }
  });

  it('name every game’s art by a path made of its id and the hash of its picture', () => {
    expect(artPath('catan')).toBe(`/art/catan-${contentHash(artFile('catan').bytes)}.webp`);
    expect(artFile('catan').type).toBe('image/webp');
  });

  it('give the collection’s games covers that differ, so a screenshot of the shelf is not one flat colour', () => {
    const ids = ['catan', 'azul', 'splendor', 'cascadia', 'wingspan', 'ticket-to-ride', 'cranium', 'scrabble'];
    expect(new Set(ids.map((id) => artFile(id).hash)).size).toBeGreaterThan(3);
  });
});
