// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  COVERS_MAX,
  VERSIONS_MAX_BYTES,
  fetchCovers,
  mainImageId,
  parseEditions,
  selectCovers,
} from '../../api/_lib/editions';

// The covers the picker offers (#408): BoardGameGeek's `thing?versions=1`
// answer read down to the English editions with a picture. The answers here
// are written in the shape BoardGameGeek sends (its own entities, attribute
// order and self-closing tags), small, and a generated one the size of the
// biggest game's (Catan, 148 editions) to hold the byte cap to a real size.

const img = (id: number, kind: 'image' | 'thumb' = 'image') =>
  kind === 'image'
    ? `https://cf.geekdo-images.com/abc__original/img/sig=/0x0/filters:format(jpeg)/pic${id}.jpg`
    : `https://cf.geekdo-images.com/abc__thumb/img/sig=/fit-in/200x150/filters:strip_icc()/pic${id}.jpg`;

interface Edition {
  id?: number;
  name?: string;
  year?: number;
  languages?: string[];
  pic?: number | null;
}

function edition({ id = 1, name = 'Edition', year, languages = ['English'], pic = id }: Edition): string {
  return `<item type="boardgameversion" id="${id}">
      ${pic === null ? '<thumbnail></thumbnail><image></image>' : `<thumbnail>${img(pic, 'thumb')}</thumbnail>\n      <image>${img(pic)}</image>`}
      <link type="boardgameversion" id="9" value="Skull" inbound="true" />
      <name type="primary" sortindex="1" value="${name}" />
      ${year === undefined ? '' : `<yearpublished value="${year}" />`}
      <productcode value="" />
      ${languages.map((l, i) => `<link type="language" id="${2184 + i}" value="${l}" />`).join('\n      ')}
      <link type="boardgamepublisher" id="1" value="Publisher &amp; Sons" />
    </item>`;
}

const answer = (editions: Edition[], main = 5000) => `<?xml version="1.0" encoding="utf-8"?>
<items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item type="boardgame" id="92415">
    <thumbnail>${img(main, 'thumb')}</thumbnail>
    <image>${img(main)}</image>
    <name type="primary" sortindex="1" value="Skull" />
    <versions>
      ${editions.map(edition).join('\n      ')}
    </versions>
  </item>
</items>`;

describe('parseEditions', () => {
  it("reads each edition's name, year, languages and pictures, decoding entities", () => {
    const xml = answer([
      { id: 1, name: 'Skull &amp; Roses', year: 2011, languages: ['German', 'English'] },
      { id: 2, name: 'Skull', languages: ['French'], pic: null },
    ]);
    expect(parseEditions(xml)).toEqual([
      { name: 'Skull & Roses', year: 2011, english: true, image: img(1), thumbnail: img(1, 'thumb') },
      { name: 'Skull', english: false, image: '', thumbnail: '' },
    ]);
  });

  it('reads only the versions block: the game itself is not an edition', () => {
    expect(parseEditions(answer([]))).toEqual([]);
    expect(parseEditions('<items></items>')).toEqual([]);
  });
});

describe('parseEditions on sparse markup', () => {
  const wrap = (inner: string) => `<versions><item type="boardgameversion" id="1">${inner}</item></versions>`;

  it('reads an edition with no name, year or links as empty, with no year key', () => {
    expect(parseEditions(wrap(''))).toStrictEqual([{ name: '', english: false, image: '', thumbnail: '' }]);
  });

  it('reads a name tag with no value, and links with no type or no value', () => {
    const xml = wrap(
      `<name type="primary" /><link id="3" value="English" /><link type="language" id="4" /><yearpublished value="2001" />`,
    );
    expect(parseEditions(xml)).toStrictEqual([{ name: '', year: 2001, english: false, image: '', thumbnail: '' }]);
  });

  it('reads a year with other attributes before its value', () => {
    expect(parseEditions(wrap('<yearpublished type="x" value="1999" />'))[0]).toMatchObject({ year: 1999 });
  });

  it('counts only a language link as a language', () => {
    const xml = wrap('<link type="boardgamepublisher" id="5" value="English" />');
    expect(parseEditions(xml)[0]).toMatchObject({ english: false });
  });
});

describe('mainImageId', () => {
  it("is the game's own picture, read before its editions", () => {
    expect(mainImageId(answer([{ id: 1 }], 777))).toBe(777);
    expect(mainImageId('<items><item><versions></versions></item></items>')).toBeNull();
  });
});

describe('selectCovers', () => {
  it('offers English editions with a picture, the main image first, then the oldest, none twice', () => {
    const covers = selectCovers(
      answer(
        [
          { id: 1, name: 'Newest', year: 2021, pic: 31 },
          { id: 2, name: 'Oldest', year: 2011, pic: 32 },
          { id: 3, name: 'Main', year: 2015, pic: 5000 },
          { id: 4, name: 'No year', pic: 33 },
          { id: 5, name: 'Same picture as Oldest', year: 2012, pic: 32 },
          { id: 6, name: 'German only', year: 2010, languages: ['German'], pic: 34 },
          { id: 7, name: 'No picture', year: 2009, pic: null },
          { id: 8, name: 'Multilingual', year: 2013, languages: ['German', 'English', 'French'], pic: 35 },
        ],
        5000,
      ),
    );
    expect(covers.map((c) => [c.name, c.imageId, c.main])).toEqual([
      ['Main', 5000, true],
      ['Oldest', 32, false],
      ['Multilingual', 35, false],
      ['Newest', 31, false],
      ['No year', 33, false],
    ]);
    expect(covers[1]).toEqual({
      imageId: 32,
      thumbnail: img(32, 'thumb'),
      image: img(32),
      name: 'Oldest',
      year: 2011,
      main: false,
    });
    expect(covers[4]).not.toHaveProperty('year');
  });

  it('offers no picture hosted anywhere but BoardGameGeek, nor a link naming no picture', () => {
    const xml = answer([{ id: 1 }])
      .replace(/https:\/\/cf\.geekdo-images\.com/g, 'https://evil.example')
      .replace('</versions>', `${edition({ id: 2, pic: 2 }).replace(/pic2\.jpg/g, 'x.jpg')}</versions>`);
    expect(selectCovers(xml)).toEqual([]);
  });

  it('keeps editions of the same year, or all without one, in the order listed', () => {
    const names = (editions: Edition[]) => selectCovers(answer(editions)).map((c) => c.name);
    expect(
      names([
        { id: 1, name: 'A', year: 2000, pic: 41 },
        { id: 2, name: 'B', year: 2000, pic: 42 },
        { id: 3, name: 'C', year: 2000, pic: 43 },
        { id: 4, name: 'D', year: 2000, pic: 44 },
      ]),
    ).toEqual(['A', 'B', 'C', 'D']);
    expect(
      names([
        { id: 1, name: 'A', pic: 41 },
        { id: 2, name: 'B', pic: 42 },
        { id: 3, name: 'C', pic: 43 },
      ]),
    ).toEqual(['A', 'B', 'C']);
  });

  it('gives a cover with no year no year key at all', () => {
    expect(selectCovers(answer([{ id: 1 }]))[0]).toStrictEqual({
      imageId: 1,
      thumbnail: img(1, 'thumb'),
      image: img(1),
      name: 'Edition',
      main: false,
    });
  });

  it('stops at the most it offers', () => {
    const many = Array.from({ length: COVERS_MAX + 20 }, (_, i) => ({
      id: i + 1,
      year: 1990 + (i % 30),
      pic: i + 100,
    }));
    expect(selectCovers(answer(many))).toHaveLength(COVERS_MAX);
  });

  it("fits the byte cap at the size of the biggest game's answer (148 editions)", () => {
    const catan = Array.from({ length: 148 }, (_, i) => ({
      id: 1000 + i,
      name: `Catan edition number ${i} with a long publisher style name`,
      year: 1995 + (i % 28),
      languages: ['English', 'German', 'French', 'Spanish'],
      pic: 4000 + i,
    }));
    expect(new TextEncoder().encode(answer(catan)).length).toBeLessThan(VERSIONS_MAX_BYTES / 4);
  });
});

describe('fetchCovers', () => {
  const ask = (response: () => Response) => {
    const request = vi.fn<typeof fetch>(async () => response());
    return { request, result: fetchCovers(92415, 'token', request, AbortSignal.timeout(5000)) };
  };

  it('asks for the entry with its versions, bearing the token, and follows no redirect', async () => {
    const { request, result } = ask(() => new Response(answer([{ id: 1, year: 2011 }])));
    expect(await result).toMatchObject({ outcome: 'found', covers: [{ imageId: 1 }] });
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('https://boardgamegeek.com/xmlapi2/thing?id=92415&versions=1');
    expect(init).toMatchObject({ redirect: 'error', headers: { Authorization: 'Bearer token' } });
  });

  it('says none for a game with no English edition with a picture', async () => {
    expect(await ask(() => new Response(answer([{ languages: ['German'] }]))).result).toEqual({ outcome: 'none' });
  });

  it('says why without a token, or with a refused one, without asking at all when there is none', async () => {
    const request = vi.fn<typeof fetch>();
    expect(await fetchCovers(92415, undefined, request, AbortSignal.timeout(5000))).toEqual({ outcome: 'no-token' });
    expect(request).not.toHaveBeenCalled();
    for (const status of [401, 403])
      expect(await ask(() => new Response('', { status })).result).toEqual({ outcome: 'refused', status });
  });

  it('retries a 202 (queued) once at once, and gives up on a second', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 202 }))
      .mockResolvedValueOnce(new Response(answer([{ id: 1 }])));
    expect(await fetchCovers(1, 't', request, AbortSignal.timeout(5000))).toMatchObject({ outcome: 'found' });
    expect(request).toHaveBeenCalledTimes(2);
    const stuck = vi.fn<typeof fetch>(async () => new Response('', { status: 202 }));
    expect(await fetchCovers(1, 't', stuck, AbortSignal.timeout(5000))).toEqual({ outcome: 'unavailable' });
    expect(stuck).toHaveBeenCalledTimes(2);
  });

  it('is unavailable for an error status, a failure to answer, or an answer over the cap', async () => {
    expect(await ask(() => new Response('', { status: 503 })).result).toEqual({ outcome: 'unavailable' });
    const cause = new TypeError('fetch failed');
    const failing = vi.fn<typeof fetch>(async () => {
      throw cause;
    });
    expect(await fetchCovers(1, 't', failing, AbortSignal.timeout(5000))).toEqual({ outcome: 'unavailable', cause });
    const big = new Response('x'.repeat(VERSIONS_MAX_BYTES + 1));
    expect(await ask(() => big).result).toEqual({ outcome: 'unavailable' });
    const declared = new Response('small', { headers: { 'content-length': String(VERSIONS_MAX_BYTES + 1) } });
    expect(await ask(() => declared).result).toEqual({ outcome: 'unavailable' });
  });

  it('reads an answer exactly at the cap, declared or streamed', async () => {
    const exact = 'x'.repeat(VERSIONS_MAX_BYTES);
    expect(await ask(() => new Response(exact)).result).toEqual({ outcome: 'none' });
    const declared = new Response('small', { headers: { 'content-length': String(VERSIONS_MAX_BYTES) } });
    expect(await ask(() => declared).result).toEqual({ outcome: 'none' });
  });

  it('is unavailable, without a cause, for a 200 with no body at all', async () => {
    expect(await ask(() => new Response(null, { status: 200 })).result).toEqual({ outcome: 'unavailable' });
  });

  it('answers a refusal, a queued answer or an error status that has no body to cancel', async () => {
    expect(await ask(() => new Response(null, { status: 403 })).result).toEqual({ outcome: 'refused', status: 403 });
    expect(await ask(() => new Response(null, { status: 503 })).result).toEqual({ outcome: 'unavailable' });
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(new Response(answer([{ id: 1 }])));
    expect(await fetchCovers(1, 't', request, AbortSignal.timeout(5000))).toMatchObject({ outcome: 'found' });
  });

  it('cancels the body of a refused, queued or failed answer', async () => {
    const cancelled = async (status: number) => {
      const res = new Response('body', { status });
      const cancel = vi.spyOn(res.body!, 'cancel');
      await fetchCovers(
        1,
        't',
        vi.fn<typeof fetch>(async () => res),
        AbortSignal.timeout(5000),
      );
      return cancel.mock.calls.length;
    };
    expect(await cancelled(401)).toBe(1);
    expect(await cancelled(503)).toBe(1);
  });
});
