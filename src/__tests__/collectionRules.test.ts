// @vitest-environment node
import { describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import {
  COLLECTION_GROUPS,
  writeUpRuleProblems,
  SUB_GAME_KINDS,
  checkedCollection,
  type CollectionGame,
} from '../../api/_db/collectionRules';
import { SUB_GAME_KINDS as COLUMN_KINDS } from '../../api/_db/schema';
import { KEYWORD_IDS } from '../../api/_lib/limits';
import { SLUG_RE } from '../../api/_lib/slug';
import { GROUP_ORDER } from '../data/keywords';
import { SCORE_PAD_KEYS } from '../data/scoreCalculators';
import { WORD_CHECKER_GAME } from '../data/wordChecker';

const KNOWN = { keywords: KEYWORD_IDS, slug: SLUG_RE };

/** A copy of the seed's collection, as JSON hands it over, with `change` made to it. */
function changed(change: (games: CollectionGame[]) => void): CollectionGame[] {
  const games = structuredClone(seed.collection) as CollectionGame[];
  change(games);
  return games;
}
const find = (games: CollectionGame[], id: string) => games.find((g) => g.id === id)!;

/** The rules `raw` breaks, one per line. */
function broken(raw: unknown): string[] {
  try {
    checkedCollection(raw, KNOWN);
    return [];
  } catch (e) {
    return (e as Error).message.split('\n').map((l) => l.trim());
  }
}

describe("the seed's collection", () => {
  it('keeps every rule and comes back as it was', () => {
    expect(checkedCollection(seed.collection, KNOWN)).toEqual(seed.collection);
  });

  // api can't import src, so the games the code keys by slug are checked here.
  it.each([...SCORE_PAD_KEYS])('holds score calculator %s', (key) => {
    expect(seed.collection.map((g) => g.id)).toContain(key.split('/')[0]);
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
        'suspicion: its time "30–60 mins" reads like "30–45 min" or "1.5 hrs"',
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
});

describe('the collection rules, edge by edge', () => {
  /** The rule lines one change to one game leaves broken. */
  const problemsOf = (id: string, change: (g: CollectionGame) => void) =>
    broken(changed((games) => change(find(games, id)))).slice(1);

  it('holds markup to a tag or an entity, in a heading or a body', () => {
    const problems = (text: string) => writeUpRuleProblems([{ heading: 'Setup', body: text }]);
    for (const markup of ['<b>x', 'x</b>', '<b class="y">x', '<br/>', '&amp;', '&nbsp;', '<A>x']) {
      expect(problems(markup), markup).toEqual(['section 0.body: holds markup']);
    }
    for (const plain of ['2 < 3 and 5 > 4', 'a <3 b', 'Tom & Jerry; again', '&; &1; &', '<>', '</>', '< b>']) {
      expect(problems(plain), plain).toEqual([]);
    }
  });

  it('names where a write-up breaks the section rules', () => {
    expect(writeUpRuleProblems([{ heading: ' ', body: 'x' }])).toEqual(['section 0.heading: is blank']);
    expect(writeUpRuleProblems('nope')).toHaveLength(1);
    expect(
      writeUpRuleProblems([
        { heading: 'A', body: 'x' },
        { heading: 'A', body: 'y' },
      ]),
    ).toEqual(['the write-up: names a section twice']);
  });

  it('takes only a whole /images/ webp file name as box art', () => {
    const image = (path: string) => broken(changed((games) => (games[0].image = path))).slice(1);
    expect(image('/images/box-1.a.webp')).toEqual([]);
    for (const bad of ['/images/box.webp.exe', '/images/box.webp/', 'x/images/box.webp', '/images/.webp']) {
      expect(image(bad), bad).toEqual(['0.image: is not a box art file the site serves']);
    }
  });

  it('asks for more than 0 minutes', () => {
    expect(problemsOf('love-letter', (g) => Object.assign(g, { dur: '0 min', minutes: 0 }))).toEqual([
      'love-letter: its minutes are above 0',
    ]);
    expect(problemsOf('love-letter', (g) => Object.assign(g, { dur: '1 min', minutes: 1 }))).toEqual([]);
  });

  it('reads a card time and a card player count whole, from their first character to their last', () => {
    const dur = (d: string) => problemsOf('love-letter', (g) => (g.dur = d));
    for (const bad of ['x20 min', '20 min!', ' 20 min', '20 mins']) {
      expect(dur(bad), bad).toEqual([`love-letter: its time "${bad}" reads like "30–45 min" or "1.5 hrs"`]);
    }
    const players = (p: string, min: number, max: number) =>
      problemsOf('love-letter', (g) => Object.assign(g, { players: p, minPlayers: min, maxPlayers: max }));
    for (const bad of ['x2–6', '2–6x', '2–6++']) {
      expect(players(bad, 2, 6), bad).toEqual([`love-letter: its players "${bad}" read like "2–4" or "2+"`]);
    }
    // Words with no count in them break no rule about the count they don't start with.
    expect(players('many', 2, 6)).toEqual([
      'love-letter: its players "many" read like "2–4" or "2+"',
      'love-letter: its players "many" end at its most',
    ]);
    // More than one digit, an open end, and a single count are all as written.
    expect(players('10–12', 10, 12)).toEqual([]);
    expect(players('2–10', 2, 10)).toEqual([]);
    expect(players('5', 5, 5)).toEqual([]);
    expect(players('2+', 2, 99)).toEqual([]);
  });

  it('reads a card time with decimals whole, at the start and the end, and holds it to its unit', () => {
    const dur = (d: string, minutes: number) => problemsOf('love-letter', (g) => Object.assign(g, { dur: d, minutes }));
    // More than one decimal place is still one number, not a number and a stray digit.
    expect(dur('1.55 hrs', 93)).toEqual([]);
    expect(dur('1–1.55 hrs', 93)).toEqual([]);
    expect(dur('1.25–1.5 hrs', 90)).toEqual([]);
    // Hours start at an hour, minutes end below it.
    expect(dur('1 hr', 60)).toEqual([]);
    expect(dur('0.5 hrs', 30)).toEqual([
      'love-letter: its time "0.5 hrs" is in hours from an hour up, and in minutes below',
    ]);
    expect(dur('59 min', 59)).toEqual([]);
    // A time off the half hour, or a range starting under an hour, stays in minutes.
    expect(dur('75 min', 75)).toEqual([]);
    expect(dur('200 min', 200)).toEqual([]);
    expect(dur('60–75 min', 75)).toEqual([]);
    expect(dur('45–75 min', 75)).toEqual([]);
    expect(dur('90–120 min', 120)).toEqual([
      'love-letter: its time "90–120 min" is in hours from an hour up, and in minutes below',
    ]);
    for (const [label, minutes] of [
      ['60 min', 60],
      ['90 min', 90],
    ] as const) {
      expect(dur(label, minutes), label).toEqual([
        `love-letter: its time "${label}" is in hours from an hour up, and in minutes below`,
      ]);
    }
  });

  it('holds a single-count card to its most', () => {
    expect(problemsOf('love-letter', (g) => Object.assign(g, { players: '4', minPlayers: 4, maxPlayers: 4 }))).toEqual(
      [],
    );
    expect(problemsOf('love-letter', (g) => Object.assign(g, { players: '4', minPlayers: 4, maxPlayers: 5 }))).toEqual([
      'love-letter: its players "4" end at its most',
    ]);
  });

  it('calls a game a deck only when every game inside it is a card game', () => {
    const inside = (g: CollectionGame, kind: 'card-game' | 'expansion', slug: string) => {
      const sub = structuredClone(
        find(
          changed(() => {}),
          'hogwarts-battle',
        ).subgames[0],
      );
      Object.assign(sub, { kind, slug, bggId: null });
      g.subgames.push(sub);
    };
    // Only card games inside make it a deck, which has no id of its own.
    expect(
      problemsOf('love-letter', (g) => {
        inside(g, 'card-game', 'a-deck');
      }),
    ).toEqual(['love-letter: is a deck, with no BoardGameGeek id of its own']);
    // A card game and an add-on inside make no deck, so its own id is fine.
    expect(
      problemsOf('love-letter', (g) => {
        inside(g, 'card-game', 'a-deck');
        inside(g, 'expansion', 'an-add-on');
      }),
    ).toEqual([]);
  });

  it('holds each rulebook and game inside to a slug', () => {
    expect(
      problemsOf('one-night-werewolf', (g) => {
        Object.assign(g.rulebooks[1], {
          slug: 'Bad_Slug',
          sub: null,
          key: 'one-night-werewolf.Bad_Slug',
          label: 'Tab',
        });
      }),
    ).toEqual(['one-night-werewolf: "Bad_Slug" is lowercase letters, digits and dashes']);
    expect(problemsOf('one-night-werewolf', (g) => (g.subgames[0].slug = 'Daybreak'))).toEqual(
      expect.arrayContaining(['one-night-werewolf: "Daybreak" is lowercase letters, digits and dashes']),
    );
  });

  it('counts only a game’s first rulebook as its own, not a further one', () => {
    expect(
      problemsOf('hogwarts-battle', (g) => {
        g.rulebooks = g.rulebooks.filter((r) => r.slug !== null && r.sub === null);
        g.subgames = [];
      }),
    ).toEqual([
      'hogwarts-battle: is on the shelf without a rulebook',
      'hogwarts-battle: has further rulebooks but none of its own',
    ]);
  });
});
