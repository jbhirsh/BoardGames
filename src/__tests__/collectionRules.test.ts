// @vitest-environment node
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import seed from '../../data/seed.json';
import {
  COLLECTION_GROUPS,
  SUB_GAME_KINDS,
  checkedCollection,
  type CollectionGame,
} from '../../api/_db/collectionRules';
import { SUB_GAME_KINDS as COLUMN_KINDS } from '../../api/_db/schema';
import { KEYWORD_IDS } from '../../api/_lib/limits';
import { SLUG_RE } from '../../api/_lib/slug';
import { GROUP_ORDER } from '../data/keywords';
import { SCORE_CALCULATORS } from '../data/scoreCalculators';
import { WORD_CHECKER_GAME } from '../data/wordChecker';

const KNOWN = { keywords: KEYWORD_IDS, slug: SLUG_RE };
const ROOT = process.cwd();

/** A copy of the seed's collection, as JSON hands it over, with `change` made to it. */
function changed(change: (games: CollectionGame[]) => void): CollectionGame[] {
  const games = structuredClone(seed.collection) as CollectionGame[];
  change(games);
  return games;
}
const find = (games: CollectionGame[], id: string) => games.find((g) => g.id === id)!;

/** The rules `raw` breaks, one per line, with its files under `root`. */
function broken(raw: unknown, root = ROOT): string[] {
  try {
    checkedCollection(raw, KNOWN, root);
    return [];
  } catch (e) {
    return (e as Error).message.split('\n').map((l) => l.trim());
  }
}

describe("the seed's collection", () => {
  it('keeps every rule, its files included, and comes back as it was', () => {
    expect(checkedCollection(seed.collection, KNOWN, ROOT)).toEqual(seed.collection);
  });

  // api can't import src, so the games the code keys by slug are checked here.
  it.each([...SCORE_CALCULATORS])('holds score calculator %s', (slug) => {
    expect(seed.collection.map((g) => g.id)).toContain(slug);
  });

  it("holds the word checker's game", () => {
    expect(seed.collection.map((g) => g.id)).toContain(WORD_CHECKER_GAME);
  });

  it("knows the site's groups and the schema's kinds, each written twice", () => {
    expect([...COLLECTION_GROUPS].sort()).toEqual([...GROUP_ORDER].sort());
    expect(SUB_GAME_KINDS).toEqual(COLUMN_KINDS);
  });
});

describe('the collection rules', () => {
  it("refuse what isn't in the answer's shape, naming where", () => {
    const lines = broken(
      changed((games) => {
        Object.assign(games[0], { status: 'WANTED', group: 'heavy', extra: 1 });
        games[1].image = '../secret.webp';
        games[2].detail[0].body = 'A <b>bold</b> claim';
        games[3].name = '  ';
      }),
    );
    expect(lines[0]).toBe("the seed's collection isn't in the answer's shape:");
    expect(lines.slice(1)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^0\.status: /),
        expect.stringMatching(/^0\.group: /),
        expect.stringMatching(/^0: .*extra/),
        '1.image: is not a box art file the site serves',
        '2.detail.0.body: holds markup',
        '3.name: is blank',
      ]),
    );
    expect(broken({ collection: [] })[0]).toBe("the seed's collection isn't in the answer's shape:");
  });

  it("hold a card's words to the filters' numbers, for a game and a game inside one", () => {
    const lines = broken(
      changed((games) => {
        Object.assign(find(games, 'suspicion'), { dur: '30–60 mins', players: '3–6' });
        Object.assign(find(games, 'love-letter'), { minutes: 30, minPlayers: 0 });
        Object.assign(find(games, 'one-night-werewolf').subgames[0], { players: '3+', maxPlayers: 7 });
        Object.assign(find(games, 'analyze-me'), { maxPlayers: 2, minPlayers: 3 });
      }),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'suspicion: its time "30–60 mins" reads like "30–45 min" or "2–4 hrs"',
        'suspicion: its players "3–6" start at the fewest',
        'love-letter: the fewest players is at least 1',
        'love-letter: its time "20 min" ends at its minutes',
        'one-night-werewolf/daybreak: its players "3+" end in + only for 99 or more',
        'one-night-werewolf/daybreak: its players "3+" end at its most',
        'analyze-me: the most players is at least the fewest',
        'analyze-me: its players "3–10" end at its most',
      ]),
    );
  });

  it('hold a game to its keywords, write-up, house rules, status and id', () => {
    const lines = broken(
      changed((games) => {
        const g = find(games, 'suspicion');
        g.keywords = ['deduction', 'deduction', 'dice'];
        g.detail = [];
        g.arriving = 'Soon';
        const h = find(games, 'hogwarts-battle');
        h.houseRules[1].name = h.houseRules[0].name;
        h.detail[1].heading = h.detail[0].heading;
        find(games, 'love-letter').keywords = [];
        find(games, 'one-night-werewolf').subgames[0].detail.push({ heading: 'New Roles', body: 'Again.' });
      }),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'suspicion: lists a keyword once',
        'suspicion: "dice" is a keyword the site knows',
        'suspicion: has a write-up',
        'suspicion: is ARRIVING exactly when it says when it arrives',
        'hogwarts-battle: names a house rule once',
        'hogwarts-battle: names a section twice',
        'love-letter: has a keyword',
        'one-night-werewolf/daybreak: names a section twice',
      ]),
    );
  });

  it('give each id and BoardGameGeek id to one game, and a difficulty only to what is played alone', () => {
    const lines = broken(
      changed((games) => {
        find(games, 'love-letter').bggId = find(games, 'suspicion').bggId;
        find(games, 'one-night-werewolf').subgames[0].bggId = 1;
        find(games, 'card-deck').bggId = 2;
        games.push({ ...find(games, 'analyze-me') });
      }),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        `BoardGameGeek id ${seed.collection.find((g) => g.id === 'suspicion')!.bggId} is given twice`,
        'the id analyze-me is given twice',
        'one-night-werewolf/daybreak: is an add-on, with no BoardGameGeek id',
        'card-deck: is a deck, with no BoardGameGeek id of its own',
      ]),
    );
  });

  it('name each rulebook by its game, and give a game on the shelf its own', () => {
    const lines = broken(
      changed((games) => {
        const h = find(games, 'hogwarts-battle');
        h.rulebooks[1].key = 'hogwarts-battle.game-9';
        h.rulebooks[2].slug = 'monster-box-of-monsters';
        h.rulebooks.at(-1)!.sub = 'chamber';
        h.rulebooks[3].label = null;
        const s = find(games, 'suspicion');
        s.id = 'Suspicion';
        s.rulebooks = [];
        const o = find(games, 'one-night-werewolf');
        o.rulebooks = o.rulebooks.slice(1);
      }),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'hogwarts-battle: rulebook hogwarts-battle.game-9 is named hogwarts-battle.game-2',
        'hogwarts-battle: names each further rulebook and game inside it once',
        'hogwarts-battle: rulebook hogwarts-battle.monster-box-4 is for a game inside it',
        'hogwarts-battle: rulebook hogwarts-battle.game-4 names its tab',
        'Suspicion: its id is lowercase letters, digits and dashes',
        'Suspicion: is on the shelf without a rulebook',
        'one-night-werewolf: is on the shelf without a rulebook',
        'one-night-werewolf: has further rulebooks but none of its own',
      ]),
    );
  });

  it("find each rulebook's PDF and text, the box art, no file left over, and the pages marked", () => {
    const root = mkdtempSync(join(tmpdir(), 'collection-'));
    try {
      for (const dir of ['public/images', 'public/rules', 'rules-text'])
        mkdirSync(join(root, dir), { recursive: true });
      const games = changed((all) => all.splice(4));
      const [first] = games;
      for (const g of games) {
        cpSync(join(ROOT, 'public', g.image), join(root, 'public', g.image));
        for (const { key } of g.rulebooks) {
          writeFileSync(join(root, 'public/rules', `${key}.pdf`), 'pdf');
          writeFileSync(join(root, 'rules-text', `${key}.txt`), '[Page 1]\nRules.\n[Page 2]\nMore.\n');
        }
      }
      expect(broken(games, root)).toEqual([]);

      writeFileSync(join(root, 'public/rules/old-name.pdf'), 'pdf');
      writeFileSync(join(root, 'rules-text/old-name.txt'), '[Page 1]\nOld.\n');
      writeFileSync(join(root, 'rules-text', `${games[1].id}.txt`), '');
      writeFileSync(join(root, 'rules-text', `${games[2].id}.txt`), '[Page 1]\nA.\n[Page 3]\nB.\n');
      const missing = {
        ...first,
        id: 'nowhere',
        image: '/images/nowhere.webp',
        rulebooks: [{ ...first.rulebooks[0], key: 'nowhere' }],
      };
      expect(broken([...games, missing], root)).toEqual(
        expect.arrayContaining([
          'nowhere: its box art /images/nowhere.webp is missing',
          'rulebook nowhere: public/rules/nowhere.pdf is missing',
          'rulebook nowhere: rules-text/nowhere.txt is empty or missing',
          `rulebook ${games[1].id}: rules-text/${games[1].id}.txt is empty or missing`,
          "public/rules/old-name.pdf is no rulebook's",
          "rules-text/old-name.txt is no rulebook's",
          `rules-text/${games[1].id}.txt: its pages aren't marked [Page 1], [Page 2], … in order from its start`,
          `rules-text/${games[2].id}.txt: its pages aren't marked [Page 1], [Page 2], … in order from its start`,
        ]),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
