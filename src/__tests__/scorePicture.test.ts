// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SCORE_PICTURES } from '../../test-fixtures/scorePictures';
import { scorePictures } from '../../api/_db/schema';
import { isSafePicture } from '../../api/_lib/scorePicture';
import { listCampaignPictures, listGames, listKingdomPictures, listRulePictures } from '../../api/_resolvers/games';
import * as pads from '../data/pads';
import { SHEET_PICTURES, TEAM_PICTURES } from '../data/sheetPads';
import { readPictures } from '../data/scorePictures';
import { testApi } from './helpers/api';
import { testDb } from './helpers/testDb';

const svg = (inside: string, settings = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"${settings}>${inside}</svg>`;
const painting = SCORE_PICTURES.find((p) => p.name === 'gardens')!.image;

describe('a picture that is safe to save and to answer', () => {
  it('is every one in the library', () => {
    const images = SCORE_PICTURES.flatMap((p) => [p.image, p.dark ?? p.image]);
    expect(images.length).toBeGreaterThan(200);
    expect(images.filter((image) => !isSafePicture(image))).toEqual([]);
  });

  it.each([
    ['a shape', '<path d="M0 0h9" stroke-linecap="round"/>'],
    ['a shape that points inside the drawing', '<defs><clipPath id="a"/></defs><g clip-path="url(#a)"></g>'],
    ['a shape with room between its settings', '<rect  width="9"\n   height="9"/>'],
    ['shapes on lines of their own', '\n  <g>\n <rect width="9"/>\n</g>\n'],
  ])('is %s', (_, inside) => {
    expect(isSafePicture(svg(inside))).toBe(true);
  });

  it('is at most 12,000 characters', () => {
    const of = (length: number) => svg(`<path d="${'0'.repeat(length - svg('<path d=""/>').length)}"/>`);
    expect([of(12_000), of(12_001)].map((image) => [image.length, isSafePicture(image)])).toEqual([
      [12_000, true],
      [12_001, false],
    ]);
  });

  it.each([
    ['a script', svg('<script>alert(1)</script>')],
    ['an empty script', svg('<script/>')],
    ['a page inside it', svg('<foreignObject></foreignObject>')],
    ['a style', svg('<style></style>')],
    ['an outside picture', svg('<image href="https://example.com/a.png"/>')],
    ['a reused shape', svg('<use href="#a"/>')],
    ['a link', svg('<a></a>')],
    ['an event', svg('<g onload="alert(1)"/>')],
    ['an event on the whole drawing', svg('', ' onload="alert(1)"')],
    ['a style setting', svg('<g style="fill:red"/>')],
    ['an address outside', svg('<g fill="url(https://example.com/a)"/>')],
    ['an address outside, in capitals', svg('<g fill="URL(//example.com/a)"/>')],
    ['an address outside, after one inside', svg('<g fill="url(#a) url(//example.com/a)"/>')],
    ['an address outside, before one inside', svg('<g fill="url(//example.com/a) url(#a)"/>')],
    ['a script address', svg('<g fill="javascript:alert(1)"/>')],
    ['a hidden letter', svg('<g fill="&#117;rl(a)"/>')],
    ['an escaped letter', svg('<g fill="\\75rl(a)"/>')],
    ['another namespace', '<svg xmlns="http://www.w3.org/1999/xhtml"></svg>'],
    ['words', svg('Hello')],
    ['a comment', svg('<!-- a -->')],
    ['an entity', '<!DOCTYPE svg [<!ENTITY a "b">]><svg></svg>'],
    ['a drawing in a drawing', svg('<svg></svg>')],
    ['a shape alone', '<path d="M0 0"/>'],
    ['a shape left open', svg('<g>')],
    ['shapes closed in the wrong order', svg('<g><defs></g></defs>')],
    ['a closing tag with a setting', svg('<g></g id="a">')],
    ['a closing tag that also closes itself', svg('<g></g/>')],
    ['a drawing cut short', '<svg viewBox="0 0 9 9">'],
    ['anything after the drawing', `${svg('')}<script/>`],
    ['anything before it', `x${svg('')}`],
    ['a huge one', svg('<g/>'.repeat(3_000))],
    ['nothing', ''],
    ['a page as a data address', 'data:text/html;base64,UklGRjIHAABXRUJQVlA4'],
    ['another file called WebP', `data:image/webp;base64,${btoa('<html>'.repeat(9))}`],
    ['a painting with more after it', `${painting}"><script>`],
    ['a painting with more before it', `x${painting}`],
    ['a web address', 'https://example.com/a.webp'],
  ])('is not %s', (_, image) => {
    expect(isSafePicture(image)).toBe(false);
  });
});

describe('the pictures the page reads', () => {
  it('are image addresses, by name', () => {
    const pictures = readPictures([
      { name: 'a', image: svg('<g fill="#fff"/>'), dark: null, framed: false },
      { name: 'b', image: painting, dark: svg(''), framed: true },
    ]);
    expect([...pictures.keys()]).toEqual(['a', 'b']);
    const plain = pictures.get('a')!;
    expect(plain).toEqual({ src: expect.stringMatching(/^data:image\/svg\+xml,%3Csvg/) as string, framed: false });
    expect(decodeURIComponent(plain.src.split(',')[1])).toBe(svg('<g fill="#fff"/>'));
    expect(pictures.get('b')).toEqual({
      src: painting,
      dark: `data:image/svg+xml,${encodeURIComponent(svg(''))}`,
      framed: true,
    });
  });

  it('are in the library, whichever a row names', () => {
    const library = new Set(SCORE_PICTURES.map((p) => p.name));
    const coded = Object.values(pads)
      .filter((v): v is pads.CodedPadSpec => typeof v === 'object' && 'fields' in v)
      .flatMap((spec) => spec.fields.flatMap((f) => (f.icon && 'picture' in f.icon ? [f.icon.picture] : [])));
    const stored = [SHEET_PICTURES, TEAM_PICTURES].flatMap((of) =>
      Object.values(of).flatMap((rows) => Object.values(rows)),
    );
    expect(coded.length).toBeGreaterThan(20);
    expect([...coded, ...stored, 'train-car'].filter((name) => !library.has(name))).toEqual([]);
  });
});

describe("the Kingdom cards' pictures", () => {
  it('are answered apart from the games, by card name, and only as small paintings', async () => {
    const db = await testDb();
    const row = (name: string, image: string) => ({ name, image, dark: null, framed: false });
    // Longer than a score sheet's picture may be, which a whole card may.
    const whole = `${painting.replace(/(?<!=)=+$/, '')}${'A'.repeat(12_000)}`;
    try {
      await db.db
        .insert(scorePictures)
        .values([
          row('kingdomino', painting),
          row('kingdom/Village', painting),
          row('kingdom/Harem (Farm)', painting),
          row('kingdom/Moat', svg('')),
          row('kingdom/Witch', 'https://example.com/witch.webp'),
          row('gardens', painting),
          row('kingdom-card/Village', whole),
          row('kingdom-card/Moat', `${whole}${'A'.repeat(68_000)}`),
        ]);
      const deps = { db: () => Promise.resolve(db.db) };
      expect(await listKingdomPictures(deps)).toEqual([
        { name: 'Harem (Farm)', image: painting },
        { name: 'Village', image: painting },
      ]);
      const cards = await listKingdomPictures(deps, true);
      expect(cards.map((c) => [c.name, c.image === whole])).toEqual([['Village', true]]);
      expect((await listGames(deps, null)).scorePictures.map((p) => p.name)).toEqual(['gardens', 'kingdomino']);
    } finally {
      db.close();
    }
  });

  it('are answered over GraphQL', async () => {
    const api = testApi();
    try {
      await (
        await api.db()
      )
        .insert(scorePictures)
        .values({ name: 'kingdom/Village', image: painting, dark: null, framed: false });
      const { data } = await api.run(
        'query { kingdomPictures { name image } whole: kingdomPictures(whole: true) { name } }',
      );
      expect(data).toEqual({ kingdomPictures: [{ name: 'Village', image: painting }], whole: [] });
    } finally {
      await api.close();
    }
  });
});

describe("the pictures of a game's pieces", () => {
  it('are answered by name, only those asked for and safe, apart from the games', async () => {
    const db = await testDb();
    const row = (name: string, image: string, dark: string | null = null) => ({ name, image, dark, framed: false });
    try {
      await db.db
        .insert(scorePictures)
        .values([
          row('rules/catan/road', painting),
          row('rules/catan/city', painting, painting),
          row('rules/catan/ore', painting),
          row('rules/catan/port', 'https://example.com/port.webp'),
          row('rules/catan/robber', painting, 'https://example.com/robber.webp'),
          row('rules/catan/wood', svg('')),
          row('kingdom/Village', painting),
          row('gardens', painting),
        ]);
      const deps = { db: () => Promise.resolve(db.db) };
      const names = ['catan/road', 'catan/city', 'catan/port', 'catan/robber', 'catan/wood', 'catan/none', 'gardens'];
      expect(await listRulePictures(deps, names)).toEqual([
        { name: 'catan/city', image: painting, dark: painting },
        { name: 'catan/road', image: painting, dark: null },
      ]);
      expect((await listGames(deps, null)).scorePictures.map((p) => p.name)).toEqual(['gardens']);
      // The first fifty names are looked up, however many are sent.
      const many = Array.from({ length: 49 }, (_, i) => `none/${i}`);
      expect(await listRulePictures(deps, [...many, 'catan/road', 'catan/ore'])).toEqual([
        { name: 'catan/road', image: painting, dark: null },
      ]);
    } finally {
      db.close();
    }
  });

  it('are answered over GraphQL', async () => {
    const api = testApi();
    try {
      await (
        await api.db()
      )
        .insert(scorePictures)
        .values({ name: 'rules/catan/road', image: painting, dark: null, framed: false });
      const { data } = await api.run('query { rulePictures(names: ["catan/road"]) { name image dark } }');
      expect(data).toEqual({ rulePictures: [{ name: 'catan/road', image: painting, dark: null }] });
    } finally {
      await api.close();
    }
  });
});

describe('the games answer', () => {
  it('gives the library by name, without one made unsafe by hand', async () => {
    const picture = (name: string, image: string, dark: string | null = null) => ({ name, image, dark, framed: false });
    const [good, bad] = [svg(''), svg('<script/>')];
    const db = await testDb();
    try {
      await db.db
        .insert(scorePictures)
        .values([picture('b', good), picture('a', good, painting), picture('c', bad), picture('d', good, bad)]);
      const { scorePictures: answered } = await listGames({ db: () => Promise.resolve(db.db) }, null);
      expect(answered).toEqual([picture('a', good, painting), picture('b', good)]);
    } finally {
      db.close();
    }
  });
});

describe("the campaign pickers' pictures", () => {
  it('are answered by scene, only as paintings, apart from the games, over GraphQL too', async () => {
    const api = testApi();
    try {
      const db = await api.db();
      const row = (name: string, image: string) => ({ name, image, dark: null, framed: false });
      await db
        .insert(scorePictures)
        .values([
          row('campaign/dcc/s1', painting),
          row('campaign/dcc/s2', svg('')),
          row('campaign/hogwarts/q', painting),
          row('campaign/9dcc/x', painting),
          row('campaign/dcc9/x', painting),
          row('gardens', painting),
        ]);
      const deps = { db: () => Promise.resolve(db) };
      expect(await listCampaignPictures(deps, 'dcc')).toEqual([{ name: 's1', image: painting }]);
      expect(await listCampaignPictures(deps, '9dcc')).toEqual([]);
      expect(await listCampaignPictures(deps, 'dcc9')).toEqual([]);
      expect((await listGames(deps, null)).scorePictures.map((p) => p.name)).toEqual(['gardens']);
      const { data } = await api.run('query { campaignPictures(scene: "hogwarts") { name image } }');
      expect(data).toEqual({ campaignPictures: [{ name: 'q', image: painting }] });
    } finally {
      await api.close();
    }
  });
});
