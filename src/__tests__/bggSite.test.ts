// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attr,
  bggSpelling,
  cleanText,
  decodeEntities,
  fetchBggItem,
  fetchBggWeight,
  normName,
  parseHonour,
  weightOf,
  type FetchLike,
} from '../../api/_lib/bggSite';

// BoardGameGeek's site and text helpers (api/_lib/bggSite.ts), each on its own:
// what bgg.test.ts reaches them through is its own.

afterEach(() => {
  vi.useRealTimers();
});

const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });

// The named entities, as the descriptions use them, each with the character it stands for.
const EXPECTED_NAMED: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  bull: '•',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  prime: '′',
  Prime: '″',
  iexcl: '¡',
  iquest: '¿',
  shy: '\u00ad',
  trade: '™',
  copy: '©',
  reg: '®',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  minus: '−',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  sup2: '²',
  sup3: '³',
  euro: '€',
  pound: '£',
  cent: '¢',
  sect: '§',
  aelig: 'æ',
  AElig: 'Æ',
  oelig: 'œ',
  OElig: 'Œ',
  oslash: 'ø',
  Oslash: 'Ø',
  szlig: 'ß',
  eth: 'ð',
  ETH: 'Ð',
  thorn: 'þ',
  THORN: 'Þ',
};

describe('decodeEntities', () => {
  it.each(Object.entries(EXPECTED_NAMED))('reads &%s; as its character', (name, char) => {
    expect(decodeEntities(`a&${name};b`)).toBe(`a${char}b`);
  });

  it.each([
    ['grave', 'à', 'a'],
    ['acute', 'é', 'e'],
    ['circ', 'ô', 'o'],
    ['tilde', 'ñ', 'n'],
    ['uml', 'ü', 'u'],
    ['ring', 'å', 'a'],
    ['cedil', 'ç', 'c'],
    ['caron', 'š', 's'],
  ])('composes a letter with %s into %s', (mark, composed, letter) => {
    expect(decodeEntities(`&${letter}${mark};`)).toBe(composed);
    expect(decodeEntities(`&${letter.toUpperCase()}${mark};`)).toBe(composed.toUpperCase());
  });

  it('leaves what it does not know as written', () => {
    for (const raw of [
      '&nosuch;',
      '&Xacute;',
      '&eacutes;',
      '&e;',
      '&toString;',
      '&constructor;',
      '&hasOwnProperty;',
      '&ab1eacute;',
      '&eacute1;',
      '&&;',
      '&;',
      '&amp',
      'amp;',
    ])
      expect(decodeEntities(raw), raw).toBe(raw);
  });

  it('reads numeric entities, decimal and hex in either case, up to U+10FFFF', () => {
    expect(decodeEntities('&#65;&#x41;&#X41;&#xe9;&#xE9;&#0;')).toBe('AAAéé\0');
    expect(decodeEntities('&#1114111;')).toBe(String.fromCodePoint(0x10ffff));
    expect(decodeEntities('&#x10FFFF;')).toBe(String.fromCodePoint(0x10ffff));
    expect(decodeEntities('&#1114112;&#x110000;')).toBe('&#1114112;&#x110000;');
    expect(decodeEntities('&#;&#x;&#xg;&#a;')).toBe('&#;&#x;&#xg;&#a;');
  });

  it('decodes twice, as BGG double-encodes, and no more', () => {
    expect(decodeEntities('&amp;amp;')).toBe('&');
    expect(decodeEntities('&amp;amp;amp;')).toBe('&amp;');
    expect(decodeEntities('&amp;mdash;')).toBe('—');
    expect(decodeEntities('&amp;#233;')).toBe('é');
    expect(decodeEntities('&#38;amp;')).toBe('&');
    expect(decodeEntities('plain')).toBe('plain');
  });
});

describe('attr', () => {
  it('reads an attribute whose name starts the tag or follows whitespace of any kind', () => {
    expect(attr('name="a"', 'name')).toBe('a');
    expect(attr('<x name="a">', 'name')).toBe('a');
    expect(attr('<x\tname="a">', 'name')).toBe('a');
    expect(attr('<x\nname="a">', 'name')).toBe('a');
    expect(attr('<x name="">', 'name')).toBe('');
  });

  it('never reads a longer name that ends in it, and goes on to the next match', () => {
    expect(attr('<x friendlyname="b">', 'name')).toBeUndefined();
    expect(attr('<x friendlyname="b" name="c">', 'name')).toBe('c');
    expect(attr('<x a="1" b="2">', 'name')).toBeUndefined();
    expect(attr('<x xname="1" yname="2" name="3">', 'name')).toBe('3');
  });

  it('answers undefined for a value with no closing quote, and the first closed one otherwise', () => {
    expect(attr('<x name="abc', 'name')).toBeUndefined();
    expect(attr('<x name="a" name="b">', 'name')).toBe('a');
    expect(attr('<x name="a>b">', 'name')).toBe('a>b');
  });
});

describe('cleanText', () => {
  it('parts the words either side of a block tag, whatever its case, closing slash or attributes', () => {
    for (const tag of [
      '<br>',
      '<br/>',
      '<br />',
      '<BR>',
      '<p>',
      '</p>',
      '<p class="x">',
      '<div>',
      '</div>',
      '<li>',
      '</li>',
      '<ul>',
      '</ul>',
      '<ol>',
      '</ol>',
      '<h1>',
      '<h2>',
      '<h3>',
      '<h4>',
      '<h5>',
      '<h6>',
      '</h6>',
    ])
      expect(cleanText(`one${tag}two`, 100), tag).toBe('one two');
  });

  it('joins the words either side of any other tag, however alike a block one it looks', () => {
    for (const tag of [
      '<i>',
      '</i>',
      '<b>',
      '<span class="p">',
      '<hr>',
      '<pre>',
      '</pre>',
      '<h7>',
      '<h0>',
      '<hh>',
      '<bra>',
      '<divx>',
      '<a href="b">',
      '<em>',
    ])
      expect(cleanText(`one${tag}two`, 100), tag).toBe('onetwo');
  });

  it('keeps a line break and its neighbours apart even when the tag has no space of its own', () => {
    expect(cleanText('a<br>b<br/>c<p>d</p>e', 100)).toBe('a b c d e');
    expect(cleanText('<i>Inkwell</i>, a game', 100)).toBe('Inkwell, a game');
  });

  it('drops control, format and soft-hyphen characters, and spaces out tabs and newlines', () => {
    expect(cleanText('a\u0000b\u200bc\u00add\u2060e\u202ef', 100)).toBe('abcdef');
    expect(cleanText('a\tb\nc\r\nd\u00a0e', 100)).toBe('a b c d e');
    expect(cleanText('  a   b  ', 100)).toBe('a b');
    expect(cleanText('&#173;x&#8203;y', 100)).toBe('xy');
  });

  it('decodes before it strips, so an encoded tag goes too, and decodes only twice', () => {
    expect(cleanText('&lt;b&gt;bold&lt;/b&gt; &amp;amp; more', 100)).toBe('bold & more');
    expect(cleanText('a &amp;amp;lt; b', 100)).toBe('a &lt; b');
  });

  it('keeps a text of exactly max, and shortens one a character over', () => {
    expect(cleanText('abcde fghij', 11)).toBe('abcde fghij');
    expect(cleanText('abcde fghijk', 11)).toBe('abcde…');
  });

  it('shortens to the whole sentences that fit, never past max', () => {
    const text = 'One two. Three four! Five six? Seven.';
    expect(cleanText(text, 8)).toBe('One two.');
    expect(cleanText(text, 20)).toBe('One two. Three four!');
    expect(cleanText(text, 19)).toBe('One two.');
    expect(cleanText(text, 30)).toBe('One two. Three four! Five six?');
    expect(cleanText(text, 36)).toBe('One two. Three four! Five six?');
    expect(cleanText('Version 2.0 is out. Next one.', 20)).toBe('Version 2.0 is out.');
    expect(cleanText('Wow!   Really?   Yes.', 14)).toBe('Wow! Really?');
  });

  it('cuts one long sentence on a word, with an ellipsis that fits within max', () => {
    expect(cleanText('abcdefgh ijklmnop qrstuvwx', 12)).toBe('abcdefgh…');
    expect(cleanText('abcdefghijklmnopqrstuvwx', 12)).toBe('abcdefghijk…');
    expect(cleanText('abcdefgh ijk. lmnopqrstuvwxyz abc', 12)).toBe('abcdefgh…');
    expect(cleanText('aaa bbb ccc ddd eee', 14)).toBe('aaa bbb ccc…');
    expect(cleanText('abcdefgh ij. lmnopqrstuvwxyz abc', 12)).toBe('abcdefgh ij.');
  });
});

describe('weightOf', () => {
  it('rounds to two places, from a string or a number', () => {
    expect(weightOf('2.234', '10')).toBe(2.23);
    expect(weightOf('2.236', '10')).toBe(2.24);
    expect(weightOf(3, 1)).toBe(3);
    expect(weightOf('3.5', 1.5)).toBe(3.5);
  });

  it('takes 1 and 5 and nothing outside them', () => {
    expect(weightOf('1', 1)).toBe(1);
    expect(weightOf('5', 1)).toBe(5);
    for (const avg of ['0.99', '5.01', '0', '', 'x', null, undefined, NaN, '-2'])
      expect(weightOf(avg, '10'), String(avg)).toBeNull();
  });

  it('wants at least one rating', () => {
    for (const votes of ['0', 0, '-3', '', 'many', null, undefined, NaN])
      expect(weightOf('3', votes), String(votes)).toBeNull();
    expect(weightOf('3', '1')).toBe(3);
  });
});

describe('parseHonour, field by field', () => {
  const cases: Array<[string, { name: string; year: number | null; result: string }]> = [
    ['2017  Golden   Geek  Best  Game   Nominee', { name: 'Golden Geek Best Game', year: 2017, result: 'Nominee' }],
    ['   2017 Golden Geek Nominee   ', { name: 'Golden Geek', year: 2017, result: 'Nominee' }],
    ['2017 Golden Geek nominee', { name: 'Golden Geek', year: 2017, result: 'Nominee' }],
    ['2017 Golden Geek WINNER', { name: 'Golden Geek', year: 2017, result: 'Winner' }],
    ['2017 Winner', { name: 'Winner', year: 2017, result: 'Winner' }],
    ['2017 special mention', { name: 'special mention', year: 2017, result: 'Special Mention' }],
    ['2017 Lys: Special Mention', { name: 'Lys', year: 2017, result: 'Special Mention' }],
    ['2017 Lys - Honorable Mention', { name: 'Lys', year: 2017, result: 'Honorable Mention' }],
    ['2017 Lys – Finalist', { name: 'Lys', year: 2017, result: 'Finalist' }],
    ['2017 Lys :- Finalist', { name: 'Lys', year: 2017, result: 'Finalist' }],
    ['2017 Lys Mention', { name: 'Lys Mention', year: 2017, result: 'Winner' }],
    ['2017 NotRecommended', { name: 'NotRecommended', year: 2017, result: 'Winner' }],
    ['Recommended', { name: 'Recommended', year: null, result: 'Recommended' }],
    ['12345 Prize', { name: '12345 Prize', year: null, result: 'Winner' }],
    ['123 Prize', { name: '123 Prize', year: null, result: 'Winner' }],
    ['2017Prize', { name: '2017Prize', year: null, result: 'Winner' }],
    ['Prize 2017', { name: 'Prize 2017', year: null, result: 'Winner' }],
    ['2017 Prize 2018 Nominee', { name: 'Prize 2018', year: 2017, result: 'Nominee' }],
    ['3rd Place', { name: '3rd Place', year: null, result: '3rd Place' }],
    ['2014 Spellenprijs - 2nd Place', { name: 'Spellenprijs', year: 2014, result: '2nd Place' }],
    ['2014 Spellenprijs: 4th place', { name: 'Spellenprijs', year: 2014, result: '4th Place' }],
    ['2014 Spellenprijs 1ST PLACE', { name: 'Spellenprijs', year: 2014, result: '1st Place' }],
    ['2014 Spellenprijs 22nd Place', { name: 'Spellenprijs', year: 2014, result: '22nd Place' }],
    ['2014 Spellenprijs 23rd Place', { name: 'Spellenprijs', year: 2014, result: '23rd Place' }],
    ['2014 Spellenprijs 11th Place', { name: 'Spellenprijs', year: 2014, result: '11th Place' }],
    ['2014 Spellenprijs 12th Place', { name: 'Spellenprijs', year: 2014, result: '12th Place' }],
    ['2014 Spellenprijs 13th Place', { name: 'Spellenprijs', year: 2014, result: '13th Place' }],
    ['2014 Spellenprijs 14th Place', { name: 'Spellenprijs', year: 2014, result: '14th Place' }],
    ['2014 Spellenprijs 10th Place', { name: 'Spellenprijs', year: 2014, result: '10th Place' }],
    ['2014 Spellenprijs 101st Place', { name: 'Spellenprijs', year: 2014, result: '101st Place' }],
    ['2014 Spellenprijs 111th Place', { name: 'Spellenprijs', year: 2014, result: '111th Place' }],
    ['2014 Spellenprijs 112th Place', { name: 'Spellenprijs', year: 2014, result: '112th Place' }],
    ['2014 Spellenprijs 113th Place', { name: 'Spellenprijs', year: 2014, result: '113th Place' }],
    ['2014 Spellenprijs 0th Place', { name: 'Spellenprijs', year: 2014, result: '0th Place' }],
    ['2014 Spellenprijs 5 Place', { name: '2014 Spellenprijs 5 Place'.slice(5), year: 2014, result: 'Winner' }],
    ["2012 Tric Trac d'Argent", { name: "Tric Trac d'Argent", year: 2012, result: '2nd Place' }],
    ['2012 Tric Trac d’Argent', { name: 'Tric Trac d’Argent', year: 2012, result: '2nd Place' }],
    ["2012 Tric Trac D'ARGENT", { name: "Tric Trac D'ARGENT", year: 2012, result: '2nd Place' }],
    ['2012 Tric Trac de bronze', { name: 'Tric Trac de bronze', year: 2012, result: '3rd Place' }],
    ["2012 Tric Trac d'Argents", { name: "Tric Trac d'Argents", year: 2012, result: 'Winner' }],
    ['2014 Spellenprijs 2nd Place Extra', { name: 'Spellenprijs 2nd Place Extra', year: 2014, result: 'Winner' }],
    ['2012 Tric Trac de Bronze Medal', { name: 'Tric Trac de Bronze Medal', year: 2012, result: 'Winner' }],
    ["d'Argent", { name: "d'Argent", year: null, result: 'Winner' }],
    ['de Bronze', { name: 'de Bronze', year: null, result: 'Winner' }],
    ['', { name: '', year: null, result: 'Winner' }],
    ['   ', { name: '', year: null, result: 'Winner' }],
  ];
  it.each(cases)('reads %j', (raw, expected) => {
    expect(parseHonour(raw)).toEqual(expected);
  });
});

describe('fetchBggItem, field by field', () => {
  const item = (body: object) => async () => respond(200, JSON.stringify({ item: body }));

  it('asks geekitems for the id, with a signal, and nothing else', async () => {
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, '{}'));
    await fetchBggItem(266192, fetchLike);
    expect(fetchLike).toHaveBeenCalledTimes(1);
    const [url, init] = fetchLike.mock.calls[0];
    expect(url).toBe('https://api.geekdo.com/api/geekitems?objectid=266192&objecttype=thing&nosession=1');
    expect(Object.keys(init ?? {})).toEqual(['signal']);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.signal?.aborted).toBe(false);
  });

  it('answers null for anything but a 200 holding an object item', async () => {
    for (const status of [201, 204, 301, 404, 500])
      expect(await fetchBggItem(1, async () => respond(status, '{"item":{}}'))).toBeNull();
    for (const body of ['{"item":[]}', '{"item":null}', '{"item":3}', '{"item":"x"}', 'null', '[]', '3', '{}'])
      expect(await fetchBggItem(1, async () => respond(200, body)), body).toBeNull();
    expect(await fetchBggItem(1, async () => respond(200, '{"item":{}}'))).toEqual({ honours: [] });
  });

  it('spends no request when the budget is spent, and one when there is a millisecond left', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, '{"item":{}}'));
    expect(await fetchBggItem(1, fetchLike, 0)).toBeNull();
    expect(await fetchBggItem(1, fetchLike, -5)).toBeNull();
    expect(fetchLike).not.toHaveBeenCalled();
    expect(await fetchBggItem(1, fetchLike, 1)).toEqual({ honours: [] });
    expect(fetchLike).toHaveBeenCalledTimes(1);
  });

  it('cleans the summary as a description, to 300 characters, and leaves it out when nothing is left', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const got = await fetchBggItem(1, item({ short_description: `  <b>Birds</b> &amp;amp; eggs.  ${long}` }));
    expect(got?.summary?.length).toBeLessThanOrEqual(300);
    expect(got?.summary?.startsWith('Birds & eggs. Sentence number 0 is here.')).toBe(true);
    expect(got?.summary?.endsWith('.')).toBe(true);
    for (const short_description of ['', '   ', '<br>', 5, null, ['x'], {}])
      expect(await fetchBggItem(1, item({ short_description })), JSON.stringify(short_description)).toEqual({
        honours: [],
      });
  });

  it('reads the honours that are named, decoded, and no others', async () => {
    const got = await fetchBggItem(
      1,
      item({
        links: {
          boardgamehonor: [
            { name: '2019 Golden Geek Best Artwork &amp;amp; Presentation Nominee' },
            { name: '  ' },
            { name: '' },
            { name: 5 },
            { name: null },
            {},
            null,
            'text',
            ['2018 X Winner'],
            { name: "2012 Tric Trac d'Argent" },
          ],
        },
      }),
    );
    expect(got).toEqual({
      honours: [
        { name: 'Golden Geek Best Artwork & Presentation', year: 2019, result: 'Nominee' },
        { name: "Tric Trac d'Argent", year: 2012, result: '2nd Place' },
      ],
    });
  });

  it('reads no honours from links that are not a list, or a list that is not under boardgamehonor', async () => {
    for (const links of [
      { boardgamehonor: {} },
      { boardgamehonor: 'x' },
      { other: [{ name: 'A Winner' }] },
      [],
      null,
      'x',
    ])
      expect(await fetchBggItem(1, item({ links })), JSON.stringify(links)).toEqual({ honours: [] });
  });

  it("gives BGG's own name, trimmed and decoded, only when it has one", async () => {
    expect(await fetchBggItem(1, item({ name: '  Wing&amp;amp;span ' }))).toEqual({ name: 'Wing&span', honours: [] });
    for (const name of ['', '   ', 5, null, [], {}])
      expect(await fetchBggItem(1, item({ name })), JSON.stringify(name)).toEqual({ honours: [] });
  });
});

describe('fetchBggWeight, field by field', () => {
  const stats = (s: unknown) => async () => respond(200, JSON.stringify({ item: { stats: s } }));

  it('asks dynamicinfo for the id, with a signal', async () => {
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, '{}'));
    await fetchBggWeight(13, fetchLike);
    const [url, init] = fetchLike.mock.calls[0];
    expect(url).toBe('https://api.geekdo.com/api/dynamicinfo?objectid=13&objecttype=thing');
    expect(Object.keys(init ?? {})).toEqual(['signal']);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers undefined unless BGG gave a stats object, and a weight or null when it did', async () => {
    expect(await fetchBggWeight(13, stats({ avgweight: '3.5', numweights: '4' }))).toBe(3.5);
    expect(await fetchBggWeight(13, stats({ avgweight: '3.5', numweights: '0' }))).toBeNull();
    expect(await fetchBggWeight(13, stats({}))).toBeNull();
    for (const bad of [[], null, 'x', 3, undefined])
      expect(await fetchBggWeight(13, stats(bad)), String(bad)).toBeUndefined();
    for (const body of [
      '{"item":[]}',
      '{"item":null}',
      '[]',
      'null',
      'x',
      '{"stats":{"avgweight":"3","numweights":"3"}}',
    ])
      expect(await fetchBggWeight(13, async () => respond(200, body)), body).toBeUndefined();
    expect(
      await fetchBggWeight(13, async () => respond(201, '{"item":{"stats":{"avgweight":"3","numweights":"3"}}}')),
    ).toBeUndefined();
  });

  it('spends no request when the budget is spent', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, '{}'));
    expect(await fetchBggWeight(13, fetchLike, 0)).toBeUndefined();
    expect(fetchLike).not.toHaveBeenCalled();
    await fetchBggWeight(13, fetchLike, 1);
    expect(fetchLike).toHaveBeenCalledTimes(1);
  });

  it('answers undefined when the request throws or the body is not JSON', async () => {
    expect(
      await fetchBggWeight(13, () => {
        return Promise.reject(new Error('down'));
      }),
    ).toBeUndefined();
    expect(
      await fetchBggWeight(13, () =>
        Promise.resolve({
          status: 200,
          text: () => {
            return Promise.reject(new Error('cut'));
          },
        }),
      ),
    ).toBeUndefined();
    expect(await fetchBggWeight(13, async () => respond(200, '{'))).toBeUndefined();
  });
});

describe('normName', () => {
  it('lowercases, turns each run of other characters into one space and trims the ends', () => {
    expect(normName('  Spirit   Island!! ')).toBe('spirit island');
    expect(normName('A--B__C')).toBe('a b c');
    expect(normName("Cat's Cradle 2")).toBe('cat s cradle 2');
    expect(normName('!!!')).toBe('');
    expect(normName('')).toBe('');
    expect(normName('Q&amp;amp;A')).toBe('q a');
    expect(normName('ABC123')).toBe('abc123');
  });
});

describe('bggSpelling', () => {
  const search = (...names: string[]) =>
    `<items total="${names.length}">${names.map((n, i) => `<item type="boardgame" id="${i}"><name type="primary" value="${n}"/></item>`).join('')}</items>`;

  it('asks one exact search with the token, and answers the hit that differs only in case, spacing or punctuation', async () => {
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, search('Spirit Island')));
    expect(await bggSpelling('spirit  island!', 'tok', fetchLike)).toBe('Spirit Island');
    expect(fetchLike).toHaveBeenCalledTimes(1);
    const [url, init] = fetchLike.mock.calls[0];
    expect(url).toBe(
      'https://boardgamegeek.com/xmlapi2/search?type=boardgame,boardgameexpansion&exact=1&query=spirit%20%20island!',
    );
    expect(init?.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(Object.keys(init ?? {}).sort()).toEqual(['headers', 'signal']);
  });

  it('encodes what was typed, and picks the first hit that matches, decoded', async () => {
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, search('Other Game', 'Q&amp;amp;A', 'Q A')));
    expect(await bggSpelling('q&a #1', 'tok', fetchLike)).toBeNull();
    expect(fetchLike.mock.calls[0][0]).toContain('&query=q%26a%20%231');
    expect(await bggSpelling('q a', 'tok', fetchLike)).toBe('Q&A');
  });

  it('reads a name tag by its value, whatever else it carries, and no other tag', async () => {
    const xml = (tag: string) => async () => respond(200, `<items><item>${tag}</item></items>`);
    expect(await bggSpelling('azul', 't', xml('<name value="Azul"/>'))).toBe('Azul');
    expect(await bggSpelling('azul', 't', xml('<name  type="primary"  sortindex="1"  value="Azul" />'))).toBe('Azul');
    expect(await bggSpelling('azul', 't', xml('<nameless value="Azul"/>'))).toBeNull();
    expect(await bggSpelling('azul', 't', xml('<name sortvalue="Azul"/>'))).toBeNull();
    expect(await bggSpelling('azul', 't', xml('<name value=""/>'))).toBeNull();
    expect(await bggSpelling('azul', 't', xml('<title value="Azul"/>'))).toBeNull();
    expect(await bggSpelling('azul', 't', async () => respond(200, '<items total="0"></items>'))).toBeNull();
  });

  it('asks nothing without a token, or for a name with no letters or digits', async () => {
    const fetchLike = vi.fn<FetchLike>(async () => respond(200, search('Azul')));
    expect(await bggSpelling('azul', undefined, fetchLike)).toBeNull();
    expect(await bggSpelling('azul', '', fetchLike)).toBeNull();
    expect(await bggSpelling('  !! ', 'tok', fetchLike)).toBeNull();
    expect(await bggSpelling('', 'tok', fetchLike)).toBeNull();
    expect(fetchLike).not.toHaveBeenCalled();
  });

  it('answers null when BGG refuses, throws or is cut off', async () => {
    for (const status of [202, 204, 401, 429, 500])
      expect(await bggSpelling('azul', 't', async () => respond(status, search('Azul')))).toBeNull();
    expect(
      await bggSpelling('azul', 't', () => {
        return Promise.reject(new Error('down'));
      }),
    ).toBeNull();
    expect(
      await bggSpelling('azul', 't', () =>
        Promise.resolve({
          status: 200,
          text: () => {
            return Promise.reject(new Error('cut'));
          },
        }),
      ),
    ).toBeNull();
  });
});
