// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { DESC_MAX, MINS_MAX, PLAYERS_MAX } from '../../api/_lib/limits';
import {
  cleanDescription,
  fetchBggItem,
  fetchBggWeight,
  parseHonour,
  parseThing,
  searchMatches,
  lookupGame,
  lookupById,
  lookupRpgFamily,
  fetchRpgFamilyItems,
  parseSearchItems,
  parseThings,
  searchGames,
  BGG_IMG_RE,
  type FetchLike,
} from '../../api/_lib/bgg';

const THING = `<?xml version="1.0" encoding="utf-8"?>
<items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item type="boardgame" id="266192">
    <thumbnail>https://cf.geekdo-images.com/x.jpg</thumbnail>
    <name type="primary" sortindex="1" value="Wingspan" />
    <name type="alternate" sortindex="1" value="Fl&#252;gelschlag" />
    <description>Wingspan is a competitive, medium-weight, card-driven, engine-building board game from Stonemaier Games.&#10;&#10;You are bird enthusiasts&amp;mdash;researchers, bird watchers, ornithologists, and collectors&amp;mdash;seeking to discover and attract the best birds to your network of wildlife preserves. Each bird extends a chain of powerful combinations in one of your habitats. These habitats focus on several key aspects of growth.</description>
    <yearpublished value="2019" />
    <minplayers value="1" />
    <maxplayers value="5" />
    <playingtime value="70" />
    <minplaytime value="40" />
    <maxplaytime value="70" />
    <link type="boardgamecategory" id="1002" value="Card Game" />
    <link type="boardgamecategory" id="1089" value="Animals" />
    <link type="boardgamemechanic" id="2664" value="Deck, Bag, and Pool Building" />
    <statistics page="1">
      <ratings>
        <ranks>
          <rank type="subtype" id="1" name="boardgame" friendlyname="Board Game Rank" value="28" bayesaverage="7.9" />
          <rank type="family" id="5497" name="strategygames" friendlyname="Strategy Game Rank" value="22" bayesaverage="7.9" />
          <rank type="family" id="5499" name="familygames" friendlyname="Family Game Rank" value="3" bayesaverage="7.9" />
        </ranks>
      </ratings>
    </statistics>
  </item>
</items>`;

const ITEM = JSON.stringify({
  item: {
    short_description: 'Attract a beautiful and diverse collection of birds to your wildlife preserve.',
    links: {
      boardgamehonor: [
        { name: '2019 Kennerspiel des Jahres Winner' },
        { name: '2019 Golden Geek Best Board Game Artwork &amp; Presentation Nominee' },
      ],
    },
  },
});

const SEARCH = `<items total="3" termsofuse="x">
  <item type="boardgame" id="292859"><name type="primary" value="Wingspan: European Expansion"/><yearpublished value="2019"/></item>
  <item type="boardgame" id="266192"><name type="primary" value="Wingspan"/><yearpublished value="2019"/></item>
  <item type="boardgame" id="300000"><name type="primary" value="Wingspan Asia"/><yearpublished value="2022"/></item>
</items>`;

/** A BoardGameGeek whose search answers `search`, each match a game of 2000. */
const searching =
  (search: string, respond: (status: number, body?: string) => ReturnType<FetchLike>): FetchLike =>
  async (url) => {
    if (url.includes('/geekitems?')) return respond(404);
    if (url.includes('/search?')) return respond(200, search);
    return respond(200, thingOf(Number(/id=(\d+)/.exec(url)?.[1]), 2000));
  };

describe('cleanDescription', () => {
  it('keeps the whole description, decoding entities and joining paragraphs', () => {
    expect(cleanDescription('First one.&#10;&#10;Second &amp;mdash; here! Third goes on and on and on.')).toBe(
      'First one. Second — here! Third goes on and on and on.',
    );
  });

  it('caps at DESC_MAX by default', () => {
    expect(cleanDescription('word '.repeat(2000)).length).toBeLessThanOrEqual(DESC_MAX);
  });

  it('keeps decimals whole and a trailing unpunctuated sentence', () => {
    expect(cleanDescription('Version 2.0 of the classic game. It plays in about 1.5 hours')).toBe(
      'Version 2.0 of the classic game. It plays in about 1.5 hours',
    );
  });

  it('leaves an out-of-range numeric entity as written instead of throwing', () => {
    expect(cleanDescription('&#9999999; boom')).toBe('&#9999999; boom');
  });

  it('shortens an over-long description to the whole sentences that fit, never cutting one', () => {
    const first = 'Skull & Roses is the quintessence of bluffing.';
    expect(cleanDescription(`${first} Each player plays a face-down card, then bids on how many to flip.`, 60)).toBe(
      first,
    );
  });

  it('decodes named entities, double-encoded as BGG sends them, and composes accented letters', () => {
    expect(
      cleanDescription(
        'Your card&amp;rsquo;s colour isn&amp;rsquo;t set&amp;hellip; &amp;ldquo;Caf&amp;eacute;&amp;rdquo; &amp;Uuml;ber.',
      ),
    ).toBe('Your card\u2019s colour isn\u2019t set\u2026 \u201cCaf\u00e9\u201d \u00dcber.');
    // Unknown names, and letter-plus-mark pairs that don't compose, stay as written.
    expect(cleanDescription('&bogus; &qacute; &eacutex;')).toBe('&bogus; &qacute; &eacutex;');
  });

  it('truncates a single very long sentence on a word boundary', () => {
    const out = cleanDescription('word '.repeat(80), 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith('…')).toBe(true);
  });

  it('returns empty for empty input', () => {
    expect(cleanDescription('')).toBe('');
  });

  it('decodes multi-digit hex entities and code points up to U+10FFFF, leaving larger ones raw', () => {
    expect(cleanDescription('It&#x2019;s fun.')).toBe('It\u2019s fun.');
    expect(cleanDescription('a&#x1F3B2;b')).toBe('a\u{1F3B2}b');
    // U+10FFFF and U+0000 decode, then go as control characters.
    expect(cleanDescription('a&#x10FFFF;b')).toBe('ab');
    expect(cleanDescription('a&#x110000;b')).toBe('a&#x110000;b');
    expect(cleanDescription('a&#0;b')).toBe('ab');
  });

  it('drops control and format characters an edit would refuse, keeping newlines as spaces', () => {
    expect(cleanDescription('Co&#173;operative\u200d play.&#10;Zero\u200bwidth.')).toBe('Cooperative play. Zerowidth.');
  });

  it('strips multi-character tags, collapses runs of whitespace and trims the ends', () => {
    expect(cleanDescription('  Hello<br />big   <em>bold</em> world.  ')).toBe('Hello big bold world.');
  });

  it('drops inline tags without leaving a space, and parts words at block tags', () => {
    expect(
      cleanDescription('In &lt;i&gt;Inkwell&lt;/i&gt;, ink.&lt;br/&gt;&lt;br/&gt;Next&lt;p&gt;line&lt;/p&gt;'),
    ).toBe('In Inkwell, ink. Next line');
  });

  it('leaves no tag behind when removing one would form another', () => {
    for (const raw of ['a&lt;scr&lt;b&gt;ipt&gt;b', '&lt;&lt;b&gt;script&gt;x', '&lt;i&lt;i&gt;&gt;x'])
      expect(cleanDescription(raw)).not.toContain('<');
  });

  it('keeps every sentence that fits', () => {
    expect(cleanDescription('One. Two! Three? Four.')).toBe('One. Two! Three? Four.');
    expect(cleanDescription('One. Two! Three? Four.', 15)).toBe('One. Two!');
  });

  it('does not truncate at exactly max, but cuts on a word boundary with an ellipsis above it', () => {
    expect(cleanDescription('aaaa bbbb', 9)).toBe('aaaa bbbb');
    expect(cleanDescription('aaaa bbbb', 8)).toBe('aaaa…');
    expect(cleanDescription('aaaa bbbb cccc', 10)).toBe('aaaa…');
  });
});

describe('parseThing', () => {
  it('reads players, time, year, description and keywords from ranks, categories and mechanics', () => {
    const d = parseThing(THING)!;
    expect(d).toMatchObject({ bggId: 266192, name: 'Wingspan', year: 2019, min: 1, max: 5, mins: 70 });
    expect(d.desc.startsWith('Wingspan is a competitive')).toBe(true);
    expect(d.desc.endsWith('These habitats focus on several key aspects of growth.')).toBe(true);
    expect(d.desc).toContain('bird enthusiasts—researchers');
    expect(d.kw.sort()).toEqual(['card-game', 'deck-building', 'family', 'strategy']);
  });

  it('returns null without an item', () => {
    expect(parseThing('<items></items>')).toBeNull();
  });

  it('defaults sensibly when fields are missing and tags short games quick-play', () => {
    const d = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="Tiny"/><playingtime value="10"/></item></items>',
    )!;
    expect(d).toMatchObject({ min: 1, max: 1, mins: 10, desc: '', year: undefined });
    expect(d.kw).toEqual(['quick-play']);
  });

  it('treats BGG\'s value="0" sentinels as unknown', () => {
    const d = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="Obscure"/><minplayers value="0"/><maxplayers value="0"/><yearpublished value="0"/></item></items>',
    )!;
    expect(d).toMatchObject({ min: 1, max: 1, year: undefined });
  });

  it('reads rank names regardless of attribute order', () => {
    const d = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="X"/><statistics><ratings><ranks><rank type="family" id="5497" friendlyname="Strategy Game Rank" name="strategygames" value="22"/></ranks></ratings></statistics></item></items>',
    )!;
    expect(d.kw).toEqual(['strategy']);
  });

  const thing = (inner: string) => parseThing(`<items><item type="boardgame" id="7">${inner}</item></items>`)!;

  it('caps players and minutes at what an entry can hold, so an add of the preview passes', () => {
    const d = parseThing(
      '<items><item type="boardgame" id="7"><name type="primary" value="Crowd"/><description>Every&#173;one plays.</description><minplayers value="3"/><maxplayers value="100"/><playingtime value="720"/></item></items>',
    )!;
    expect(d).toMatchObject({ min: 3, max: PLAYERS_MAX, mins: MINS_MAX, desc: 'Everyone plays.' });
    // A minimum past the cap comes down with it, so min never exceeds max.
    expect(thing('<minplayers value="150"/><maxplayers value="999"/>')).toMatchObject({
      min: PLAYERS_MAX,
      max: PLAYERS_MAX,
    });
    expect(thing(`<maxplaytime value="${MINS_MAX + 1}"/>`).mins).toBe(MINS_MAX);
    expect(thing(`<playingtime value="${MINS_MAX}"/>`).mins).toBe(MINS_MAX);
    expect(thing(`<maxplayers value="${PLAYERS_MAX}"/>`).max).toBe(PLAYERS_MAX);
  });

  it('ignores unranked ranks and rank tags missing an attribute', () => {
    expect(thing('<rank type="family" name="strategygames" value="Not Ranked"/>').kw).toEqual([]);
    expect(thing('<rank type="family" name="strategygames"/>').kw).toEqual([]);
    expect(thing('<rank type="family" value="22"/>').kw).toEqual([]);
  });

  it('only maps category and mechanic links that carry a value', () => {
    expect(thing('<link type="boardgamefamily" id="1" value="Party Game"/>').kw).toEqual([]);
    expect(thing('<link type="boardgamecategory" id="1"/>').kw).toEqual([]);
    expect(thing('<link type="boardgamemechanic" id="1" value="Party Game"/>').kw).toEqual(['party']);
  });

  it('tags quick-play up to and including 15 minutes', () => {
    expect(thing('<playingtime value="15"/>').kw).toEqual(['quick-play']);
    expect(thing('<playingtime value="16"/>').kw).toEqual([]);
  });

  it("keeps the thumbnail URL only when it is an https link on BGG's image CDN", () => {
    expect(parseThing(THING)?.img).toBe('https://cf.geekdo-images.com/x.jpg');
    expect(thing('<thumbnail> https://cf.geekdo-images.com/y.png </thumbnail>').img).toBe(
      'https://cf.geekdo-images.com/y.png',
    );
    expect(thing('<thumbnail>http://insecure.example/x.jpg</thumbnail>').img).toBeUndefined();
    // Only BGG's image CDN, which is all an entry's box art may come from.
    expect(thing('<thumbnail>https://evil.example/x.jpg</thumbnail>').img).toBeUndefined();
    expect(thing('<thumbnail>https://cf.geekdo-images.com.evil.example/x.jpg</thumbnail>').img).toBeUndefined();
    expect(thing('<thumbnail>not a url</thumbnail>').img).toBeUndefined();
    expect(thing('').img).toBeUndefined();
  });

  it('reads the primary name in any attribute order and tolerates its absence', () => {
    expect(thing('<name sortindex="1" type="primary" value="Order"/>').name).toBe('Order');
    expect(thing('<name value="Reversed" type="primary"/>').name).toBe('Reversed');
    expect(thing('<name type="alternate" value="Alt"/><name value="Second" type="primary"/>').name).toBe('Second');
    expect(thing('<name type="alternate" value="Alt"/>').name).toBe('');
    expect(thing('<name type="primary"/>').name).toBe('');
    expect(thing('').name).toBe('');
  });
});

// The first game a search offers for a name, as a lookup with only one match uses it.
const pickSearchId = (xml: string, wanted: string) => searchMatches(xml, wanted)[0]?.id ?? null;

describe('which search hit a name picks', () => {
  it('prefers an exact (normalised) name match over the first hit', () => {
    expect(pickSearchId(SEARCH, 'wingspan')).toBe(266192);
    expect(pickSearchId(SEARCH, 'WINGSPAN!')).toBe(266192);
  });

  it('accepts a match on the title before a colon', () => {
    expect(pickSearchId(SEARCH, 'wingspan european expansion')).toBe(292859);
  });

  it('returns null rather than guessing when nothing matches', () => {
    expect(pickSearchId(SEARCH, 'Wingspan Oceania')).toBeNull();
    expect(pickSearchId('<items total="0"></items>', 'x')).toBeNull();
    expect(pickSearchId(SEARCH, '---')).toBeNull();
  });

  const item = (id: number, name?: string) =>
    `<item type="boardgame" id="${id}">${name === undefined ? '' : `<name type="primary" value="${name}"/>`}<yearpublished value="2020"/></item>`;

  it('matches the title before a colon only when the whole name starts with it', () => {
    expect(pickSearchId(`<items>${item(1, 'Sounds Fishy: Party Edition')}</items>`, 'sounds fishy')).toBe(1);
    expect(pickSearchId(`<items>${item(2, 'Wingspan Asia')}</items>`, 'wingspan')).toBeNull();
    expect(pickSearchId(`<items>${item(3, 'Fishy: Sounds')}</items>`, 'sounds')).toBeNull();
  });

  it('tolerates an item without a name and never matches it on an empty target', () => {
    expect(pickSearchId(`<items>${item(5)}</items>`, 'wingspan')).toBeNull();
    expect(pickSearchId(`<items>${item(5)}</items>`, '---')).toBeNull();
  });
});

describe('lookupGame', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });
  // Deliberately low-entropy so secret scanners don't mistake it for a key.
  const TOKEN = 'bgg-test-token';

  it('searches exactly, then fetches the thing, with a timeout signal on every request', async () => {
    const calls: string[] = [];
    const signals: unknown[] = [];
    const fetchLike: FetchLike = vi.fn(async (url: string, init?: { signal?: AbortSignal }) => {
      calls.push(url);
      signals.push(init?.signal);
      if (url.includes('/search?')) return respond(200, SEARCH);
      return respond(200, THING);
    });
    const r = await lookupGame('Wingspan', TOKEN, fetchLike);
    expect(r.outcome).toBe('found');
    expect(r.outcome === 'found' && r.details.bggId).toBe(266192);
    expect(calls[0]).toContain('exact=1&query=Wingspan');
    expect(calls[1]).toContain('/thing?id=266192&stats=1');
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
  });

  it('retries a 202 once and falls back to a loose search when exact finds nothing', async () => {
    vi.useFakeTimers();
    const statuses = [202, 200, 200, 200];
    const bodies = ['', '<items total="0"></items>', SEARCH, THING];
    let i = 0;
    const fetchLike: FetchLike = vi.fn(async (url: string) => {
      if (url.includes('/geekitems?')) return respond(404);
      const r = respond(statuses[i], bodies[i]);
      i++;
      return r;
    });
    const p = lookupGame('WINGSPAN', TOKEN, fetchLike);
    await vi.runAllTimersAsync();
    const r = await p;
    vi.useRealTimers();
    expect(r.outcome === 'found' && r.details.name).toBe('Wingspan');
    expect(i).toBe(4);
  });

  it('gives up once the time budget is spent instead of retrying, as BGG not answering', async () => {
    const fetchLike: FetchLike = vi.fn(async () => respond(202));
    expect(await lookupGame('Wingspan', TOKEN, fetchLike, 1000)).toEqual({ outcome: 'unavailable' });
    // Exact search 202 with < RETRY_MS left means no retry, then the loose search also 202s once.
    expect(fetchLike).toHaveBeenCalledTimes(2);
  });

  it('retries a persistent 202 exactly once per request when time allows, then says BGG did not answer', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const fetchLike: FetchLike = vi.fn(async (url: string) => {
      calls.push(url);
      return respond(202);
    });
    const p = lookupGame('Wingspan', TOKEN, fetchLike, 60_000);
    await vi.runAllTimersAsync();
    const r = await p;
    vi.useRealTimers();
    expect(r).toEqual({ outcome: 'unavailable' });
    expect(calls.filter((u) => u.includes('exact=1'))).toHaveLength(2);
    expect(calls.filter((u) => !u.includes('exact=1'))).toHaveLength(2);
  });

  it('does not fetch at all when the budget is already exhausted', async () => {
    vi.useFakeTimers();
    const fetchLike: FetchLike = vi.fn(async () => respond(202));
    const r = await lookupGame('Wingspan', TOKEN, fetchLike, 0);
    vi.useRealTimers();
    expect(r).toEqual({ outcome: 'unavailable' });
    expect(fetchLike).not.toHaveBeenCalled();
  });

  it('does not wait for a retry when exactly the retry interval is left', async () => {
    vi.useFakeTimers();
    const start = Date.now();
    const fetchLike: FetchLike = vi.fn(async () => respond(202));
    const p = lookupGame('Wingspan', TOKEN, fetchLike, 1500);
    await vi.runAllTimersAsync();
    const r = await p;
    const elapsed = Date.now() - start;
    vi.useRealTimers();
    expect(r).toEqual({ outcome: 'unavailable' });
    expect(elapsed).toBe(0);
    expect(fetchLike).toHaveBeenCalledTimes(2);
  });

  it('sends the API token as a bearer header on every XML API request, and never to the site API', async () => {
    const inits: Array<{ headers?: Record<string, string> } | undefined> = [];
    const site: Array<{ headers?: Record<string, string> } | undefined> = [];
    const fetchLike: FetchLike = vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
      if (url.startsWith('https://api.geekdo.com/')) {
        site.push(init);
        return respond(404);
      }
      inits.push(init);
      return respond(200, url.includes('/thing?') ? THING : SEARCH);
    });
    await lookupGame('Wingspan', TOKEN, fetchLike, 6000);
    expect(inits).toHaveLength(2);
    for (const init of inits) expect(init?.headers).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(site).toHaveLength(1);
    expect(site[0]?.headers).toBeUndefined();
  });

  it("adds BGG's summary and honours from geekitems, fetched beside the thing", async () => {
    const fetchLike: FetchLike = vi.fn(async (url: string) => {
      if (url.includes('/geekitems?objectid=266192&')) return respond(200, ITEM);
      return respond(200, url.includes('/thing?') ? THING : SEARCH);
    });
    const r = await lookupGame('Wingspan', TOKEN, fetchLike);
    expect(r.outcome === 'found' && r.details).toMatchObject({
      summary: 'Attract a beautiful and diverse collection of birds to your wildlife preserve.',
      honours: [
        { name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' },
        { name: 'Golden Geek Best Board Game Artwork & Presentation', year: 2019, result: 'Nominee' },
      ],
    });
  });

  it('still finds the game when geekitems fails, without a summary or honours', async () => {
    const fetchLike: FetchLike = vi.fn(async (url: string) => {
      if (url.includes('/geekitems?')) throw new Error('down');
      return respond(200, url.includes('/thing?') ? THING : SEARCH);
    });
    const r = await lookupGame('Wingspan', TOKEN, fetchLike);
    expect(r.outcome).toBe('found');
    expect(r.outcome === 'found' && r.details.summary).toBeUndefined();
    expect(r.outcome === 'found' && r.details.honours).toBeUndefined();
  });

  it('does not call BGG at all without a token, and says so', async () => {
    for (const token of [undefined, '']) {
      const fetchLike: FetchLike = vi.fn(async () => respond(200, SEARCH));
      expect(await lookupGame('Wingspan', token, fetchLike)).toEqual({ outcome: 'no-token' });
      expect(fetchLike).not.toHaveBeenCalled();
    }
  });

  it.each([401, 403])('reports a %i as the token refused, without retrying or searching again', async (status) => {
    const fetchLike: FetchLike = vi.fn(async () => respond(status));
    expect(await lookupGame('Wingspan', TOKEN, fetchLike)).toEqual({ outcome: 'refused', status });
    expect(fetchLike).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal from the loose search or the thing request too', async () => {
    const loose: FetchLike = vi.fn(async (url: string) =>
      url.includes('exact=1') ? respond(200, '<items total="0"></items>') : respond(401),
    );
    expect(await lookupGame('Wingspan', TOKEN, loose)).toEqual({ outcome: 'refused', status: 401 });
    const thing: FetchLike = vi.fn(async (url: string) =>
      url.includes('/thing?') ? respond(403) : respond(200, SEARCH),
    );
    expect(await lookupGame('Wingspan', TOKEN, thing)).toEqual({ outcome: 'refused', status: 403 });
  });

  it('does not retry a non-202 error, and reports it as BGG not answering', async () => {
    vi.useFakeTimers();
    const fetchLike: FetchLike = vi.fn(async () => respond(500));
    const p = lookupGame('x', TOKEN, fetchLike);
    await vi.runAllTimersAsync();
    const r = await p;
    vi.useRealTimers();
    expect(r).toEqual({ outcome: 'unavailable' });
    expect(fetchLike).toHaveBeenCalledTimes(2);
  });

  it('turns a network failure or a timeout into unavailable, keeping the cause', async () => {
    const down = new TypeError('fetch failed');
    const r = await lookupGame(
      'Wingspan',
      TOKEN,
      vi.fn(() => {
        return Promise.reject(down);
      }),
    );
    expect(r).toEqual({ outcome: 'unavailable', cause: down });
    const thingFails: FetchLike = vi.fn(async (url: string) => {
      if (url.includes('/thing?')) throw new DOMException('timed out', 'TimeoutError');
      return respond(200, SEARCH);
    });
    expect((await lookupGame('Wingspan', TOKEN, thingFails)).outcome).toBe('unavailable');
  });

  it('decides on the loose search when the exact one fails', async () => {
    const fetchLike: FetchLike = vi.fn(async (url: string) =>
      url.includes('exact=1') ? respond(500) : respond(200, '<items total="0"></items>'),
    );
    expect(await lookupGame('Wingspan', TOKEN, fetchLike)).toEqual({ outcome: 'no-match' });
  });

  it('says no match when nothing matches the typed name or the thing has no item', async () => {
    expect(
      await lookupGame(
        'x',
        TOKEN,
        vi.fn(async () => respond(200, '<items total="0"></items>')),
      ),
    ).toEqual({ outcome: 'no-match' });
    expect(
      await lookupGame(
        'Wingspan Oceania',
        TOKEN,
        vi.fn(async () => respond(200, SEARCH)),
      ),
    ).toEqual({ outcome: 'no-match' });
    const empty: FetchLike = vi.fn(async (url: string) =>
      respond(200, url.includes('/thing?') ? '<items></items>' : SEARCH),
    );
    expect(await lookupGame('Wingspan', TOKEN, empty)).toEqual({ outcome: 'no-match' });
  });

  it('says BGG did not answer when the thing request errors', async () => {
    const fetchLike: FetchLike = vi.fn(async (url: string) => respond(url.includes('/thing?') ? 503 : 200, SEARCH));
    expect(await lookupGame('Wingspan', TOKEN, fetchLike)).toEqual({ outcome: 'unavailable' });
  });
});

describe('parseThing, for the section and the weight', () => {
  it('keeps the categories and mechanics as BGG names them, and the section they give', () => {
    const d = parseThing(THING)!;
    expect(d.categories).toEqual(['Card Game', 'Animals']);
    expect(d.mechanics).toEqual(['Deck, Bag, and Pool Building']);
    expect(d.section).toBe('strategy');
  });

  it('reads the weight to two places, only when someone rated it and it is within 1 to 5', () => {
    const rated = THING.replace('</ratings>', '<averageweight value="2.4612" /><numweights value="900" /></ratings>');
    expect(parseThing(rated)!.weight).toBe(2.46);
    const heavy = rated.replace('2.4612', '3.6');
    expect(parseThing(heavy)!.section).toBe('heavy');
    expect(parseThing(rated.replace('value="900"', 'value="0"'))!.weight).toBeUndefined();
    expect(parseThing(rated.replace('2.4612', '0'))!.weight).toBeUndefined();
    expect(parseThing(rated.replace('2.4612', '5.2'))!.weight).toBeUndefined();
    expect(parseThing(THING)!.weight).toBeUndefined();
  });
});

describe('parseHonour', () => {
  it.each([
    ['2017 Golden Geek Best Cooperative Game Nominee', 'Golden Geek Best Cooperative Game', 2017, 'Nominee'],
    ['2017 Board Game Quest Awards Best Coop Game Winner', 'Board Game Quest Awards Best Coop Game', 2017, 'Winner'],
    ['2020 Origins Awards Best Board Game Finalist', 'Origins Awards Best Board Game', 2020, 'Finalist'],
    ['2018 Spiel des Jahres Recommended', 'Spiel des Jahres', 2018, 'Recommended'],
    ["2015 Gamers' Choice Awards Inductee", "Gamers' Choice Awards", 2015, 'Inductee'],
    ["2019 Meeple's Choice Award Runner-up", "Meeple's Choice Award", 2019, 'Runner-up'],
    ['2016 Lys Grand Public Honorable Mention', 'Lys Grand Public', 2016, 'Honorable Mention'],
    ['2016 Lys Grand Public Special Mention', 'Lys Grand Public', 2016, 'Special Mention'],
    ['2014 Nederlandse Spellenprijs 2nd Place', 'Nederlandse Spellenprijs', 2014, '2nd Place'],
    ['2014 Nederlandse Spellenprijs 3rd Place', 'Nederlandse Spellenprijs', 2014, '3rd Place'],
    ['2013 Juego del Año 11th Place', 'Juego del Año', 2013, '11th Place'],
    ["2012 Tric Trac d'Argent", "Tric Trac d'Argent", 2012, '2nd Place'],
    ['2012 Tric Trac de Bronze', 'Tric Trac de Bronze', 2012, '3rd Place'],
    [
      '2009 International Gamers Awards - General Strategy; Two-players',
      'International Gamers Awards - General Strategy; Two-players',
      2009,
      'Winner',
    ],
    ["2011 Tric Trac d'Or", "Tric Trac d'Or", 2011, 'Winner'],
    ['Vuoden Peli Adult Game of the Year', 'Vuoden Peli Adult Game of the Year', null, 'Winner'],
  ])('reads %s', (raw, name, year, result) => {
    expect(parseHonour(raw)).toEqual({ name, year, result });
  });
});

describe('fetchBggItem and fetchBggWeight', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });

  it('reads the summary and honours, decoding and cleaning them', async () => {
    const item = await fetchBggItem(266192, async () => respond(200, ITEM));
    expect(item?.summary).toBe('Attract a beautiful and diverse collection of birds to your wildlife preserve.');
    expect(item?.honours).toHaveLength(2);
    expect(item?.honours[1].name).toBe('Golden Geek Best Board Game Artwork & Presentation');
  });

  it('leaves the summary out when BGG has none, and skips honours without a name', async () => {
    const body = JSON.stringify({ item: { short_description: null, links: { boardgamehonor: [{ name: '' }, {}] } } });
    expect(await fetchBggItem(1, async () => respond(200, body))).toEqual({ honours: [] });
    expect(await fetchBggItem(1, async () => respond(200, JSON.stringify({ item: {} })))).toEqual({ honours: [] });
  });

  it('answers null for a 404, a body that is not JSON or not an item, a throw, or a spent budget', async () => {
    expect(await fetchBggItem(1, async () => respond(404))).toBeNull();
    expect(await fetchBggItem(1, async () => respond(200, '<html>'))).toBeNull();
    expect(await fetchBggItem(1, async () => respond(200, '[]'))).toBeNull();
    expect(
      await fetchBggItem(1, () => {
        return Promise.reject(new Error('timeout'));
      }),
    ).toBeNull();
    const fetchLike = vi.fn(async () => respond(200, ITEM));
    expect(await fetchBggItem(1, fetchLike, 0)).toBeNull();
    expect(fetchLike).not.toHaveBeenCalled();
  });

  it('reads a weight from dynamicinfo: a number, null when unrated, undefined when BGG did not answer', async () => {
    const stats = (s: object) => async () => respond(200, JSON.stringify({ item: { stats: s } }));
    expect(await fetchBggWeight(13, stats({ avgweight: '2.2834', numweights: '7000' }))).toBe(2.28);
    expect(await fetchBggWeight(13, stats({ avgweight: '0', numweights: '0' }))).toBeNull();
    expect(await fetchBggWeight(13, async () => respond(500))).toBeUndefined();
    expect(await fetchBggWeight(13, async () => respond(200, '{}'))).toBeUndefined();
  });
});

// Three games BGG lists as "Container": the Valley Games original and the 2026 Allplay edition share a name (#367).
const CONTAINER_SEARCH = `<items total="3">
  <item type="boardgame" id="26990"><name type="primary" value="Container"/><yearpublished value="2007"/></item>
  <item type="boardgame" id="453740"><name type="primary" value="Container"/><yearpublished value="2026"/></item>
  <item type="boardgameexpansion" id="500001"><name type="primary" value="Container: More Containers"/><yearpublished value="2026"/></item>
</items>`;
const thingOf = (id: number, year: number) =>
  `<items><item type="boardgame" id="${id}"><name type="primary" value="Container"/><yearpublished value="${year}"/><minplayers value="3"/><maxplayers value="5"/><playingtime value="90"/></item></items>`;

describe('searchMatches', () => {
  it('lists every game with the name, each with its year, and not the expansion that only starts with it', () => {
    expect(searchMatches(CONTAINER_SEARCH, 'container')).toEqual([
      { id: 26990, name: 'Container', year: 2007 },
      { id: 453740, name: 'Container', year: 2026 },
    ]);
  });

  it('lists a game once when the search names it twice (a second name of the same game)', () => {
    const twice = `<items>
  <item type="boardgameexpansion" id="355958"><name type="primary" value="Dominion: Seaside"/><yearpublished value="2022"/></item>
  <item type="boardgameexpansion" id="355958"><name type="alternate" value="Dominion: Seaside"/><yearpublished value="2022"/></item>
</items>`;
    expect(searchMatches(twice, 'dominion seaside')).toEqual([{ id: 355958, name: 'Dominion: Seaside', year: 2022 }]);
  });

  it('falls back to the part before a colon only when no whole name matches, and says nothing for no match', () => {
    expect(searchMatches(CONTAINER_SEARCH, 'container deluxe')).toEqual([]);
    expect(
      searchMatches(`<items><item id="1"><name value="Ticket to Ride: Europe"/></item></items>`, 'ticket to ride'),
    ).toEqual([{ id: 1, name: 'Ticket to Ride: Europe' }]);
    expect(searchMatches('<items></items>', 'container')).toEqual([]);
    expect(searchMatches(CONTAINER_SEARCH, '---')).toEqual([]);
  });
});

describe('lookupGame, for a name several games share', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });
  const TOKEN = 'bgg-test-token';

  it('answers ambiguous with each game, rather than the first of them', async () => {
    const fetchLike: FetchLike = vi.fn(async (url: string) => {
      if (url.includes('/geekitems?')) return respond(404);
      if (url.includes('/search?')) return respond(200, CONTAINER_SEARCH);
      return respond(200, url.includes('id=26990') ? thingOf(26990, 2007) : thingOf(453740, 2026));
    });
    const r = await lookupGame('Container', TOKEN, fetchLike);
    expect(r.outcome).toBe('ambiguous');
    expect(r.outcome === 'ambiguous' && r.matches.map((m) => [m.bggId, m.year])).toEqual([
      [453740, 2026],
      [26990, 2007],
    ]);
  });

  it('skips a game BGG has nothing in, and answers the one left as the one found', async () => {
    const fetchLike: FetchLike = async (url) => {
      if (url.includes('/geekitems?')) return respond(404);
      if (url.includes('/search?')) return respond(200, CONTAINER_SEARCH);
      return url.includes('id=453740') ? respond(200, thingOf(453740, 2026)) : respond(200, '<items></items>');
    };
    const r = await lookupGame('Container', TOKEN, fetchLike);
    expect(r.outcome === 'found' && r.details.bggId).toBe(453740);
    const none: FetchLike = async (url) =>
      url.includes('/search?') ? respond(200, CONTAINER_SEARCH) : respond(200, '<items></items>');
    expect((await lookupGame('Container', TOKEN, none)).outcome).toBe('no-match');
  });

  it('fails as BGG failing when any of the games does not answer, rather than offer the others as the only ones', async () => {
    const only: FetchLike = async (url) => {
      if (url.includes('/geekitems?')) return respond(404);
      if (url.includes('/search?')) return respond(200, CONTAINER_SEARCH);
      return url.includes('id=453740') ? respond(200, thingOf(453740, 2026)) : respond(500);
    };
    expect((await lookupGame('Container', TOKEN, only)).outcome).toBe('unavailable');
    const none: FetchLike = async (url) => (url.includes('/search?') ? respond(200, CONTAINER_SEARCH) : respond(500));
    expect((await lookupGame('Container', TOKEN, none)).outcome).toBe('unavailable');
  });
});

describe('lookupGame, for more games than a sheet offers', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });

  it('offers the newest five, so the rest are reached by pasting their id', async () => {
    const years = [2001, 2002, 2003, 2004, 2005, 2006, 2007];
    const search = `<items>${years
      .map(
        (y) =>
          `<item type="boardgame" id="${y}"><name type="primary" value="Container"/><yearpublished value="${y}"/></item>`,
      )
      .join('')}</items>`;
    const fetchLike = searching(search, respond);
    const r = await lookupGame('Container', 'bgg-test-token', fetchLike);
    expect(r.outcome === 'ambiguous' && r.matches.map((m) => m.bggId)).toEqual([2007, 2006, 2005, 2004, 2003]);
  });
});

describe('lookupById', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });

  it('fetches that game, with the same outcomes as a lookup by name', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      return url.includes('/geekitems?') ? respond(404) : respond(200, thingOf(453740, 2026));
    };
    const r = await lookupById(453740, 'bgg-test-token', fetchLike);
    expect(r.outcome === 'found' && [r.details.bggId, r.details.year, r.details.max]).toEqual([453740, 2026, 5]);
    expect(calls.some((u) => u.includes('/thing?id=453740&stats=1'))).toBe(true);
    expect(await lookupById(1, undefined, fetchLike)).toEqual({ outcome: 'no-token' });
    expect(await lookupById(1, 't', async () => respond(401))).toEqual({ outcome: 'refused', status: 401 });
    expect(
      (
        await lookupById(1, 't', async (u) =>
          u.includes('/geekitems?') ? respond(404) : respond(200, '<items></items>'),
        )
      ).outcome,
    ).toBe('no-match');
    expect((await lookupById(1, 't', async () => respond(500))).outcome).toBe('unavailable');
  });
});

describe('BGG_IMG_RE', () => {
  it("accepts only an https address wholly on BGG's image CDN", () => {
    expect(BGG_IMG_RE.test('https://cf.geekdo-images.com/x.jpg')).toBe(true);
    expect(BGG_IMG_RE.test('https://cf.geekdo-images.com/x.jpg and more')).toBe(false);
    expect(BGG_IMG_RE.test('see https://cf.geekdo-images.com/x.jpg')).toBe(false);
    expect(BGG_IMG_RE.test('http://evil.example/?u=https://cf.geekdo-images.com/x.jpg')).toBe(false);
  });
});

describe('parseThing, for numbers in repeated or odd tags', () => {
  const withNums = (first: string) =>
    parseThing(`<items><item id="9">${first}<minplayers value="3"/><name type="primary" value="G"/></item></items>`)!;

  it.each(['x5', '5x', 'abc', '', '-2', '2.5'])('skips a minplayers tag whose value is %j and reads the next', (v) => {
    expect(withNums(`<minplayers value="${v}"/>`).min).toBe(3);
  });

  it('skips a minplayers tag with no value and reads the next', () => {
    expect(withNums('<minplayers/>').min).toBe(3);
  });

  it('reads the weight when other attributes come before its value', () => {
    const xml = `<items><item id="9"><name type="primary" value="G"/><averageweight id="a" value="2.5"/><numweights id="b" value="10"/></item></items>`;
    expect(parseThing(xml)!.weight).toBe(2.5);
  });

  it('reads a year when other attributes come before its value', () => {
    expect(parseThing('<item id="9"><yearpublished id="y" value="2001"/></item>')!.year).toBe(2001);
  });
});

describe('parseSearchItems and searchMatches, for odd items', () => {
  const items = (...xs: string[]) => `<items>${xs.join('')}</items>`;

  it('drops an item with a non-numeric, zero or negative id, and keeps id 1', () => {
    const xml = items(
      '<item id="x"><name value="A"/></item>',
      '<item id="0"><name value="B"/></item>',
      '<item id="-3"><name value="C"/></item>',
      '<item id="1"><name value="D"/></item>',
      '<item><name value="E"/></item>',
    );
    expect(parseSearchItems(xml)).toEqual([{ id: 1, name: 'D' }]);
  });

  it('drops an item with no name or an empty one', () => {
    expect(parseSearchItems(items('<item id="5"></item>', '<item id="6"><name value=""/></item>'))).toEqual([]);
  });

  it('reads a year that follows other attributes', () => {
    const xml = items('<item id="5"><name value="A"/><yearpublished type="y" value="1999"/></item>');
    expect(parseSearchItems(xml)).toEqual([{ id: 5, name: 'A', year: 1999 }]);
    expect(searchMatches(xml, 'a')).toEqual([{ id: 5, name: 'A', year: 1999 }]);
  });

  it('searchMatches drops an item with a non-numeric id', () => {
    expect(searchMatches(items('<item id="x"><name value="A"/></item>'), 'a')).toEqual([]);
  });

  it('parseThings drops an item with no id', () => {
    expect(parseThings('<items><item><name type="primary" value="A"/></item></items>')).toEqual([]);
  });
});

describe('lookup results, exactly', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });

  it('has no cause when BGG answered with an error status', async () => {
    const r = await lookupGame('x', 't', async () => respond(500));
    expect(Object.keys(r)).toEqual(['outcome']);
  });

  it('offers the newest games first whatever order BGG lists them, and the ones with no year last', async () => {
    const entries: [number, number | null][] = [
      [3, 2010],
      [1, null],
      [7, 2020],
      [2, 2005],
      [6, 2018],
      [4, 2012],
      [5, 2015],
    ];
    const search = `<items>${entries
      .map(([id, y]) => `<item id="${id}"><name value="Container"/>${y ? `<yearpublished value="${y}"/>` : ''}</item>`)
      .join('')}</items>`;
    const fetchLike = searching(search, respond);
    const r = await lookupGame('Container', 't', fetchLike);
    expect(r.outcome === 'ambiguous' && r.matches.map((m) => m.bggId)).toEqual([7, 6, 5, 4, 3]);
  });
});

describe('searchGames, for the shape of its answers', () => {
  const answer = (body: string, status = 200) => ({ status, text: () => Promise.resolve(body) });
  const found = (id: number, year?: number) =>
    `<item id="${id}"><name type="primary" value="G${id}"/>${year ? `<yearpublished value="${year}"/>` : ''}</item>`;
  const detail = (id: number, year?: number) =>
    `<item id="${id}"><name type="primary" value="G${id}"/>${year ? `<yearpublished value="${year}"/>` : ''}</item>`;

  it('asks for no more than ten hits', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => i + 1);
    const fetchLike = vi.fn<FetchLike>((url) =>
      Promise.resolve(
        answer(
          String(url).includes('/search')
            ? `<items>${ids.map((i) => found(i)).join('')}</items>`
            : `<items>${ids.map((i) => detail(i)).join('')}</items>`,
        ),
      ),
    );
    const r = await searchGames('g', 't', fetchLike);
    expect(String(fetchLike.mock.calls[1][0])).toContain('/thing?id=1,2,3,4,5,6,7,8,9,10');
    expect(String(fetchLike.mock.calls[1][0])).not.toContain('11');
    expect(r.outcome === 'found' && r.hits.length).toBe(10);
  });

  it('does not ask for details when the search finds nothing', async () => {
    const fetchLike = vi.fn<FetchLike>(() => Promise.resolve(answer('<items></items>')));
    expect(await searchGames('g', 't', fetchLike)).toEqual({ outcome: 'no-match' });
    expect(fetchLike).toHaveBeenCalledTimes(1);
  });

  it('skips a hit the details lack, and says no match when none has details', async () => {
    const search = `<items>${found(1)}${found(2)}</items>`;
    const some = (url: string) =>
      Promise.resolve(answer(url.includes('/search') ? search : `<items>${detail(2)}</items>`));
    const r = await searchGames('g', 't', some);
    expect(r.outcome === 'found' && r.hits.map((h) => h.id)).toEqual([2]);
    const none = (url: string) => Promise.resolve(answer(url.includes('/search') ? search : '<items></items>'));
    expect(await searchGames('g', 't', none)).toEqual({ outcome: 'no-match' });
  });

  it("takes the year from the search when the details have none, and the details' year first otherwise", async () => {
    const search = `<items>${found(1, 1999)}${found(2, 1999)}${found(3)}</items>`;
    const things = `<items>${detail(1)}${detail(2, 2010)}${detail(3)}</items>`;
    const r = await searchGames('g', 't', (url) => Promise.resolve(answer(url.includes('/search') ? search : things)));
    expect(r.outcome === 'found' && r.hits.map((h) => [h.id, h.year])).toEqual([
      [1, 1999],
      [2, 2010],
      [3, undefined],
    ]);
    expect(r.outcome === 'found' && 'year' in r.hits[2]).toBe(false);
  });
});

describe('role-playing games (BGG rpgitem)', () => {
  const respond = (status: number, body = '') => Promise.resolve({ status, text: () => Promise.resolve(body) });
  const RPG_SEARCH =
    '<items total="1"><item type="rpgitem" id="118267"><name type="primary" value="Dungeon Crawler Carl Role Playing Game"/><yearpublished value="2024"/></item></items>';
  const RPG_THING =
    '<items><item type="rpgitem" id="118267"><thumbnail>https://cf.geekdo-images.com/abc__thumb/pic1.jpg</thumbnail><name type="primary" value="Dungeon Crawler Carl Role Playing Game"/><description>A dungeon crawl.</description><yearpublished value="2024"/></item></items>';
  const EMPTY_SEARCH = '<items total="0"></items>';

  it('reads an rpgitem as a role-playing game', () => {
    const d = parseThing(RPG_THING);
    expect([d?.rpg, d?.bggId, d?.name, d?.year]).toEqual([
      true,
      118267,
      'Dungeon Crawler Carl Role Playing Game',
      2024,
    ]);
    expect(parseThing(thingOf(453740, 2026))?.rpg).toBeUndefined();
  });

  it('searches RPG items when no board game has the name, and asks for the rpgitem', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes('type=rpgitem&query=')) return respond(200, RPG_SEARCH);
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      if (url.includes('/geekitems?')) throw new Error('an RPG is never asked of the board games site');
      return respond(200, RPG_THING);
    };
    const r = await lookupGame('Dungeon Crawler Carl Role Playing Game', 'bgg-test-token', fetchLike);
    expect(r.outcome === 'found' && [r.details.rpg, r.details.bggId]).toEqual([true, 118267]);
    expect(calls.some((u) => u.includes('/thing?id=118267&type=rpgitem'))).toBe(true);
    expect(calls.some((u) => u.includes('/geekitems?'))).toBe(false);
  });

  it('keeps a name both have as the board game, and says no match when neither has it', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      return url.includes('/search?') ? respond(200, EMPTY_SEARCH) : respond(200, '');
    };
    expect(await lookupGame('Nothing Here', 'bgg-test-token', fetchLike)).toEqual({ outcome: 'no-match' });
    expect(calls.filter((u) => u.includes('type=rpgitem'))).toHaveLength(1);
    const seen: string[] = [];
    await lookupGame('Wingspan', 'bgg-test-token', async (url) => {
      seen.push(url);
      return url.includes('/search?') ? respond(200, SEARCH) : respond(200, THING);
    });
    expect(seen.some((u) => u.includes('rpgitem'))).toBe(false);
  });

  const ITEM_SEARCH = (ids: [number, string][]) =>
    `<items>${ids.map(([id, n]) => `<item type="rpgitem" id="${id}"><name type="primary" value="${n}"/><yearpublished value="2025"/></item>`).join('')}</items>`;

  it('offers items whose names start with a long name when asked for similar ones', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes('type=rpgitem&query=dungeon%20crawler%20carl')) {
        return respond(
          200,
          ITEM_SEARCH([
            [472442, 'Dungeon Crawler Carl Role Playing Game Starter Set: World Dungeon Floors 1-2'],
            [999, 'Dungeon Crawler Cats'],
          ]),
        );
      }
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      return respond(200, RPG_THING);
    };
    const r = await lookupGame('Dungeon Crawler Carl Role Player Game', 'bgg-test-token', fetchLike, 6000, true);
    expect(r.outcome === 'found' && r.details.rpg).toBe(true);
    expect(calls.some((u) => u.includes('/thing?id=472442&type=rpgitem'))).toBe(true);
    expect(calls.some((u) => u.includes('/thing?id=999'))).toBe(false);
    expect(calls.some((u) => u.includes('type=boardgame,boardgameexpansion&query=dungeon%20crawler%20carl'))).toBe(
      true,
    );
  });

  it('offers a similar board game and an RPG item together, and never without being asked', async () => {
    const fetchLike: FetchLike = async (url) => {
      if (url.includes('type=boardgame,boardgameexpansion&query=dungeon%20crawler%20carl')) {
        return respond(200, SEARCH.replace(/Wingspan/g, 'Dungeon Crawler Carl Card Game'));
      }
      if (url.includes('type=rpgitem&query=dungeon%20crawler%20carl')) {
        return respond(200, ITEM_SEARCH([[472442, 'Dungeon Crawler Carl RPG']]));
      }
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      return respond(200, url.includes('rpgitem') ? RPG_THING : THING);
    };
    const similar = await lookupGame('Dungeon Crawler Carl Role Player Game', 'bgg-test-token', fetchLike, 6000, true);
    expect(similar.outcome).toBe('ambiguous');
    expect(await lookupGame('Dungeon Crawler Carl Role Player Game', 'bgg-test-token', fetchLike)).toEqual({
      outcome: 'no-match',
    });
    expect(await lookupGame('Dungeon Crawler', 'bgg-test-token', fetchLike, 6000, true)).toEqual({
      outcome: 'no-match',
    });
  });

  it('searches for similar names only when nothing has the name, and only for three words or more', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      if (url.toLowerCase().includes('type=rpgitem&query=dungeon%20crawler%20carl%20role'))
        return respond(200, RPG_SEARCH);
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      return respond(200, RPG_THING);
    };
    // The exact name finds it: no second search.
    await lookupGame('Dungeon Crawler Carl Role Playing Game', 'bgg-test-token', fetchLike, 6000, true);
    expect(calls.filter((u) => u.includes('/search?'))).toHaveLength(3);
    // Two words never search by prefix.
    calls.length = 0;
    await lookupGame('Nothing Here', 'bgg-test-token', fetchLike, 6000, true);
    expect(calls.filter((u) => u.includes('/search?'))).toHaveLength(3);
    // Three words do.
    calls.length = 0;
    await lookupGame('Dungeon Crawler Carl', 'bgg-test-token', fetchLike, 6000, true);
    expect(calls.filter((u) => u.includes('/search?'))).toHaveLength(5);
  });

  it('keeps a similar board game a board game and a similar RPG item an RPG', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes('type=boardgame,boardgameexpansion&query=dungeon%20crawler%20carl')) {
        return respond(200, SEARCH.replace(/Wingspan/g, 'Dungeon Crawler Carl Card Game'));
      }
      if (url.includes('type=rpgitem&query=dungeon%20crawler%20carl')) {
        return respond(200, ITEM_SEARCH([[472442, 'Dungeon Crawler Carl RPG']]));
      }
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      return respond(200, url.includes('type=rpgitem') ? RPG_THING : THING);
    };
    await lookupGame('Dungeon Crawler Carl Role Player Game', 'bgg-test-token', fetchLike, 6000, true);
    expect(calls.some((u) => u.includes('/thing?id=472442&type=rpgitem'))).toBe(true);
    const boardThings = calls.filter((u) => u.includes('/thing?') && !u.includes('rpgitem'));
    expect(boardThings.length).toBeGreaterThan(0);
  });

  it('says a similar search that BGG refused or failed', async () => {
    const answer =
      (bad: 'boardgame' | 'rpgitem'): FetchLike =>
      async (url) => {
        if (
          url.includes(
            `type=${bad === 'boardgame' ? 'boardgame,boardgameexpansion' : 'rpgitem'}&query=dungeon%20crawler%20carl`,
          )
        ) {
          return respond(500);
        }
        return respond(200, EMPTY_SEARCH);
      };
    for (const bad of ['boardgame', 'rpgitem'] as const) {
      const r = await lookupGame('Dungeon Crawler Carl Role Player Game', 'bgg-test-token', answer(bad), 6000, true);
      expect(r.outcome).toBe('unavailable');
    }
  });

  const FAMILY = JSON.stringify({
    item: { links: { rpgitem: [{ objectid: '472443' }, { objectid: '472442' }, { objectid: 'x' }] } },
  });

  it('reads the item ids of a role-playing line from the site API, which needs no token', async () => {
    const urls: string[] = [];
    const ids = await fetchRpgFamilyItems(118267, async (url) => {
      urls.push(url);
      return respond(200, FAMILY);
    });
    expect(ids).toEqual([472443, 472442]);
    expect(urls).toEqual(['https://api.geekdo.com/api/geekitems?objectid=118267&objecttype=rpg&nosession=1']);
    const odd =
      '{"item":{"links":{"rpgitem":[null,{"objectid":"0"},{"objectid":"-3"},{"objectid":"1.5"},{"objectid":"x"},{"objectid":"7"}]}}}';
    expect(await fetchRpgFamilyItems(1, async () => respond(200, odd))).toEqual([7]);
    expect(await fetchRpgFamilyItems(1, async () => respond(404))).toBeNull();
    expect(await fetchRpgFamilyItems(1, async () => respond(200, '{"item":{"links":{}}}'))).toBeNull();
  });

  it('offers the items of a role-playing line, as rpgitems', async () => {
    const calls: string[] = [];
    const fetchLike: FetchLike = async (url) => {
      calls.push(url);
      return url.includes('/geekitems?') ? respond(200, FAMILY) : respond(200, RPG_THING);
    };
    const r = await lookupRpgFamily(118267, 'bgg-test-token', fetchLike);
    expect(r.outcome).toBe('ambiguous');
    expect(calls.filter((u) => u.includes('/thing?id=47244') && u.includes('&type=rpgitem'))).toHaveLength(2);
    expect(await lookupRpgFamily(1, undefined, fetchLike)).toEqual({ outcome: 'no-token' });
  });

  it('says what a role-playing line with no items, one item, or a failing item gives', async () => {
    const line = (items: string) => async (url: string) =>
      url.includes('/geekitems?') ? respond(200, `{"item":{"links":{"rpgitem":${items}}}}`) : respond(200, RPG_THING);
    expect(await lookupRpgFamily(1, 't', line('[]'))).toEqual({ outcome: 'no-match' });
    expect(await lookupRpgFamily(1, 't', async () => respond(404))).toEqual({ outcome: 'unavailable' });
    const one = await lookupRpgFamily(1, 't', line('[{"objectid":"5"}]'));
    expect(one.outcome === 'found' && one.details.rpg).toBe(true);
    const mixed = async (url: string) => {
      if (url.includes('/geekitems?')) return respond(200, FAMILY);
      return respond(200, url.includes('id=472443') ? '<items></items>' : RPG_THING);
    };
    const kept = await lookupRpgFamily(1, 't', mixed);
    expect(kept.outcome === 'found' && kept.details.name).toBe('Dungeon Crawler Carl Role Playing Game');
    const many = `{"item":{"links":{"rpgitem":[${[1, 2, 3, 4, 5, 6, 7].map((n) => `{"objectid":"${n}"}`).join(',')}]}}}`;
    const asked: string[] = [];
    await lookupRpgFamily(1, 't', async (url) => {
      if (url.includes('/geekitems?')) return respond(200, many);
      asked.push(url);
      return respond(200, RPG_THING);
    });
    expect(asked).toHaveLength(5);
    const empty = async (url: string) =>
      url.includes('/geekitems?') ? respond(200, FAMILY) : respond(200, '<items></items>');
    expect(await lookupRpgFamily(1, 't', empty)).toEqual({ outcome: 'no-match' });
    const down = async (url: string) => (url.includes('/geekitems?') ? respond(200, FAMILY) : respond(500));
    expect((await lookupRpgFamily(1, 't', down)).outcome).toBe('unavailable');
  });

  it('looks an RPG up by id as an rpgitem', async () => {
    const calls: string[] = [];
    const r = await lookupById(
      472442,
      'bgg-test-token',
      async (url) => {
        calls.push(url);
        return respond(200, RPG_THING);
      },
      6000,
      true,
    );
    expect(r.outcome).toBe('found');
    expect(calls).toEqual(['https://boardgamegeek.com/xmlapi2/thing?id=472442&type=rpgitem']);
  });

  it('reads an rpgitem whatever order its attributes come in', () => {
    expect(
      parseThing('<items><item id="118267" type="rpgitem"><name type="primary" value="X"/></item></items>')?.rpg,
    ).toBe(true);
  });

  it('says why when the RPG search fails, and looks up one hit by its own id', async () => {
    const searchOf =
      (rpgStatus: number): FetchLike =>
      async (url) =>
        url.includes('type=rpgitem&query=') ? respond(rpgStatus) : respond(200, EMPTY_SEARCH);
    expect((await lookupGame('X Game', 'bgg-test-token', searchOf(500))).outcome).toBe('unavailable');
    expect(await lookupGame('X Game', 'bgg-test-token', searchOf(401))).toEqual({ outcome: 'refused', status: 401 });
  });

  it('offers the RPGs that share a name, each looked up as an rpgitem', async () => {
    const two =
      '<items><item type="rpgitem" id="1"><name type="primary" value="Twin"/></item><item type="rpgitem" id="2"><name type="primary" value="Twin"/></item></items>';
    const calls: string[] = [];
    const r = await lookupGame('Twin', 'bgg-test-token', async (url) => {
      calls.push(url);
      if (url.includes('type=rpgitem&query=')) return respond(200, two);
      if (url.includes('/search?')) return respond(200, EMPTY_SEARCH);
      return respond(200, RPG_THING);
    });
    expect(r.outcome).toBe('ambiguous');
    expect(calls.filter((u) => u.includes('type=rpgitem') && u.includes('/thing?'))).toHaveLength(2);
  });
});
