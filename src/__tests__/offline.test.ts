// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  parseRange,
  rangeHeaders,
  routeFor,
  rulebookSize,
  SAVE_ON_OPEN_BELOW,
  savesOnOpen,
  savesRulebook,
  savingData,
  WARM_PARAM,
  withoutWarm,
} from '../utils/offline';

const ORIGIN = 'https://game-room.example';
const SHELL = new Set(['/assets/index-abc.js', '/words/enable.txt', '/favicon-32.png']);
const STORE = 'https://store1.public.blob.vercel-storage.com';
const route = (path: string, method = 'GET', mode = 'no-cors', origin = ORIGIN) =>
  routeFor({ url: `${origin}${path}`, method, mode }, ORIGIN, SHELL);

describe('routeFor', () => {
  it('leaves the API to the network, whatever the method', () => {
    expect(route('/api/votes')).toBe('skip');
    expect(route('/api/chat', 'POST', 'cors')).toBe('skip');
    expect(route('/api/suggestions?action=pending', 'GET', 'navigate')).toBe('skip');
  });

  it('takes the games query over GET, and only it, for the saved answer', () => {
    expect(route('/api/graphql?query=q&operationName=Games', 'GET', 'cors')).toBe('games');
    expect(route('/api/graphql?operationName=Games', 'POST', 'cors')).toBe('skip');
    expect(route('/api/graphql?operationName=Session', 'GET', 'cors')).toBe('skip');
    expect(route('/api/other?operationName=Games', 'GET', 'cors')).toBe('skip');
    expect(route('/elsewhere?operationName=Games', 'GET', 'cors')).toBe('skip');
    expect(route('/api/graphql?operationName=Games', 'GET', 'cors', 'https://elsewhere.example')).toBe('skip');
  });

  it('takes the cards query the same way, kept apart from the games', () => {
    expect(route('/api/graphql?query=q&operationName=ApprovedCards', 'GET', 'cors')).toBe('cards');
    expect(route('/api/graphql?operationName=ApprovedCards', 'POST', 'cors')).toBe('skip');
  });

  it('leaves other sites alone', () => {
    expect(route('/api/rest_v1/page/definition/cat', 'GET', 'cors', 'https://en.wiktionary.org')).toBe('skip');
    expect(route('/rules/catan.pdf', 'GET', 'no-cors', 'https://elsewhere.example')).toBe('skip');
  });

  it("answers for the store's rulebooks as for this site's, ranges and all, and saves its box art as fetched", () => {
    const store = (path: string, method = 'GET', mode = 'cors') => route(path, method, mode, STORE);
    expect(store('/rules/catan.pdf')).toBe('rulebook');
    expect(store('/rules/catan.cities-and-knights.pdf', 'HEAD')).toBe('rulebook');
    // A rulebook the site found itself (#391), in its own folder.
    expect(store('/site/rules/sprawl.pdf')).toBe('rulebook');
    expect(store('/rules/catan.pdf', 'POST')).toBe('skip');
    expect(store('/art/catan-0123456789ab.webp')).toBe('asset');
    expect(store('/art/catan-0123456789ab.webp', 'HEAD')).toBe('skip');
    // Only those two folders and kinds, and only the store's host, over https.
    for (const path of [
      '/notes.txt',
      '/art/catan.png',
      '/art/nested/x.webp',
      '/rules/nested/x.pdf',
      '/rules/x.txt',
      '/site/x.pdf',
      '/site/art/catan-0123456789ab.webp',
      '/art/catan-0123456789ab.webp.bak',
      '/art/catan-0123456789ab.webpx',
      '/rules/catan.pdf.bak',
      '/rules/catan.pdfx',
      '/site/rules/catan.pdf.bak',
      '/other/rules/catan.pdf',
      '/other/site/rules/catan.pdf',
      '/',
    ]) {
      expect(store(path), path).toBe('skip');
    }
    for (const host of [
      'https://store1.public.blob.vercel-storage.com.evil.example',
      'http://store1.public.blob.vercel-storage.com',
      'https://evil.example',
      'https://public.blob.vercel-storage.com',
      'https://store1.blob.vercel-storage.com',
    ]) {
      expect(route('/rules/catan.pdf', 'GET', 'cors', host), host).toBe('skip');
      expect(route('/art/catan-0123456789ab.webp', 'GET', 'cors', host), host).toBe('skip');
    }
  });

  it('answers pages from the network with the saved app behind it', () => {
    expect(route('/', 'GET', 'navigate')).toBe('page');
    expect(route('/rules/catan', 'GET', 'navigate')).toBe('page');
    expect(route('/first?w=qi', 'GET', 'navigate')).toBe('page');
  });

  it('takes a rulebook as a rulebook, even opened as a page of its own, and its HEAD too', () => {
    expect(route('/rules/catan.pdf')).toBe('rulebook');
    // The site's own folder is the store's alone.
    expect(route('/site/rules/catan.pdf')).not.toBe('rulebook');
    expect(route('/rules/catan.seafarers.pdf', 'GET', 'navigate')).toBe('rulebook');
    expect(route('/rules/catan.pdf', 'HEAD', 'cors')).toBe('rulebook');
    expect(route('/rules/catan.pdf', 'POST', 'cors')).toBe('skip');
    // Only PDFs straight under /rules/.
    expect(route('/rules/nested/catan.pdf')).toBe('skip');
    expect(route('/rules/catan.txt')).toBe('skip');
    expect(route('/old/rules/catan.pdf')).toBe('skip');
    expect(route('/rules/catan.pdf.bak')).toBe('skip');
  });

  it('answers precached files from the cache first', () => {
    expect(route('/assets/index-abc.js')).toBe('shell');
    expect(route('/words/enable.txt')).toBe('shell');
    expect(route('/favicon-32.png')).toBe('shell');
  });

  it("saves the app's other files as they are fetched", () => {
    expect(route('/assets/later-chunk-def.js')).toBe('asset');
    expect(route('/art/ark-nova-0123456789ab.webp')).toBe('asset');
    expect(route('/pdfjs/wasm/openjpeg.wasm')).toBe('asset');
    // Only from the top of the site.
    expect(route('/old/assets/index-abc.js')).toBe('skip');
  });

  it('leaves everything else to the browser', () => {
    expect(route('/_vercel/insights/script.js')).toBe('skip');
    expect(route('/sw.js')).toBe('skip');
    expect(route('/assets/index-abc.js', 'HEAD')).toBe('skip');
    expect(route('/art/catan.webp', 'POST')).toBe('skip');
    // The art the site served itself before the files moved to storage is gone, so nothing is saved for it.
    expect(route('/images/catan.webp')).toBe('skip');
    expect(route('/', 'POST', 'navigate')).toBe('skip');
  });
});

describe('savesRulebook', () => {
  it("saves the whole rulebook for a reader's request", () => {
    expect(savesRulebook({ url: 'https://x.example/rules/a.pdf' })).toBe(true);
    expect(savesRulebook({ url: 'https://store1.public.blob.vercel-storage.com/rules/a.pdf?x=1' })).toBe(true);
  });

  it('saves nothing for a warm request, which fetches only its ranges: marked in its address, not by a header', () => {
    expect(WARM_PARAM).toBe('warm');
    expect(savesRulebook({ url: 'https://x.example/rules/a.pdf?warm=1' })).toBe(false);
    expect(savesRulebook({ url: 'https://store1.public.blob.vercel-storage.com/rules/a.pdf?warm=1' })).toBe(false);
  });

  it('takes the mark off for the address that is fetched and kept, and nothing else', () => {
    expect(withoutWarm('https://x.example/rules/a.pdf?warm=1')).toBe('https://x.example/rules/a.pdf');
    expect(withoutWarm('https://x.example/rules/a.pdf?b=2&warm=1')).toBe('https://x.example/rules/a.pdf?b=2');
    expect(withoutWarm('https://x.example/rules/a.pdf')).toBe('https://x.example/rules/a.pdf');
  });
});

describe('rulebookSize', () => {
  const answer = (status: number, headers: Record<string, string>) => ({ status, headers: new Headers(headers) });

  it("reads the whole file's size from a range's Content-Range", () => {
    expect(rulebookSize(answer(206, { 'Content-Range': 'bytes 0-65535/16445120', 'Content-Length': '65536' }))).toBe(
      16445120,
    );
    expect(rulebookSize(answer(206, { 'Content-Range': ' bytes 100-199/2048 ' }))).toBe(2048);
  });

  it('reads it from the Content-Length of the whole file, or of a HEAD for it', () => {
    expect(rulebookSize(answer(200, { 'Content-Length': '1470444' }))).toBe(1470444);
    expect(rulebookSize(answer(200, { 'Content-Length': ' 2048 ' }))).toBe(2048);
  });

  it("knows no size it isn't told, nor one from another answer", () => {
    expect(rulebookSize(answer(206, { 'Content-Range': 'bytes 0-99/*' }))).toBeNull();
    expect(rulebookSize(answer(206, { 'Content-Range': 'bytes */2048' }))).toBeNull();
    expect(rulebookSize(answer(206, { 'Content-Range': 'bytes 0-99/2048 extra' }))).toBeNull();
    expect(rulebookSize(answer(206, { 'Content-Range': 'items bytes 0-99/2048' }))).toBeNull();
    expect(rulebookSize(answer(200, { 'Content-Length': 'about 2048' }))).toBeNull();
    expect(rulebookSize(answer(206, { 'Content-Length': '100' }))).toBeNull();
    expect(rulebookSize(answer(200, {}))).toBeNull();
    expect(rulebookSize(answer(200, { 'Content-Length': '12abc' }))).toBeNull();
    expect(rulebookSize(answer(200, { 'Content-Range': 'bytes 0-99/2048' }))).toBeNull();
    expect(rulebookSize(answer(404, { 'Content-Length': '9' }))).toBeNull();
    expect(rulebookSize(answer(304, { 'Content-Length': '2048' }))).toBeNull();
  });
});

describe('savesOnOpen', () => {
  const reader = { url: 'https://x.example/rules/a.pdf' };
  const whole = (bytes: number) => ({ status: 200, headers: new Headers({ 'Content-Length': String(bytes) }) });
  const range = (bytes: number) => ({
    status: 206,
    headers: new Headers({ 'Content-Range': `bytes 0-65535/${bytes}` }),
  });

  it('saves a rulebook under 3 MB when it is opened, whether the answer is whole or a range', () => {
    expect(SAVE_ON_OPEN_BELOW).toBe(3_000_000);
    expect(savesOnOpen(reader, range(1_470_444), false)).toBe(true);
    expect(savesOnOpen(reader, whole(SAVE_ON_OPEN_BELOW - 1), false)).toBe(true);
  });

  it('leaves one of 3 MB or more for Save for offline', () => {
    expect(savesOnOpen(reader, range(SAVE_ON_OPEN_BELOW), false)).toBe(false);
    expect(savesOnOpen(reader, whole(16_445_120), false)).toBe(false);
  });

  it("leaves one whose size isn't said, and any when the browser is saving data", () => {
    expect(savesOnOpen(reader, { status: 200, headers: new Headers() }, false)).toBe(false);
    expect(savesOnOpen(reader, range(1_470_444), true)).toBe(false);
  });

  it('saves nothing for a warm request, however small the rulebook', () => {
    expect(savesOnOpen({ url: `${reader.url}?warm=1` }, range(2048), false)).toBe(false);
  });
});

describe('savingData', () => {
  it("reads the browser's data saver where it says, and counts it off where it doesn't", () => {
    expect(savingData({ connection: { saveData: true } })).toBe(true);
    expect(savingData({ connection: { saveData: false } })).toBe(false);
    expect(savingData({ connection: {} })).toBe(false);
    expect(savingData({})).toBe(false);
  });
});

describe('parseRange', () => {
  it('sends the whole file with no Range header', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('', 1000)).toBeNull();
  });

  it('reads a closed range, both ends inclusive', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange(' bytes=500-999 ', 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange('bytes=5-5', 1000)).toEqual({ start: 5, end: 5 });
  });

  it('trims a range that runs past the end to the file', () => {
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
  });

  it('reads an open-ended range to the end of the file', () => {
    expect(parseRange('bytes=250-', 1000)).toEqual({ start: 250, end: 999 });
  });

  it('reads a suffix range as the last n bytes, at most the whole file', () => {
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 });
  });

  it("refuses ranges that can't be met", () => {
    expect(parseRange('bytes=1000-1100', 1000)).toBe('unsatisfiable');
    expect(parseRange('bytes=1000-', 1000)).toBe('unsatisfiable');
    expect(parseRange('bytes=999-', 1000)).toEqual({ start: 999, end: 999 });
    expect(parseRange('bytes=-0', 1000)).toBe('unsatisfiable');
    expect(parseRange('bytes=-10', 0)).toBe('unsatisfiable');
  });

  it("answers what it doesn't understand with the whole file", () => {
    expect(parseRange('bytes=0-10, 20-30', 1000)).toBeNull();
    expect(parseRange('items=0-10', 1000)).toBeNull();
    expect(parseRange('bytes=a-b', 1000)).toBeNull();
    expect(parseRange('bytes=0-10x', 1000)).toBeNull();
    // Not ranges at all, by HTTP's grammar: ignored rather than refused.
    expect(parseRange('bytes=600-500', 1000)).toBeNull();
    expect(parseRange('bytes=-', 1000)).toBeNull();
    expect(parseRange('xbytes=0-10', 1000)).toBeNull();
  });
});

describe('rangeHeaders', () => {
  it('describes the part and the whole', () => {
    expect(rangeHeaders({ start: 100, end: 199 }, 1000, 'application/pdf')).toEqual({
      'Content-Type': 'application/pdf',
      'Content-Length': '100',
      'Content-Range': 'bytes 100-199/1000',
      'Accept-Ranges': 'bytes',
    });
  });
});
