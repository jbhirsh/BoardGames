import seed from '../test-fixtures/game-room.fixture.json' with { type: 'json' };
import { collectionGame, type AnsweredGame } from '../src/data/collection';
import type { Game } from '../src/data/types';
import { artFile, artPath, rulebookFile, rulebookPath } from './fixtures/files';

/**
 * The games query's stubbed answer (Query.games): the collection and the
 * written wishlist (test-fixtures/game-room.fixture.json; the collection verbatim, as the API
 * answers it), one approved friend's suggestion, and made-up BoardGameGeek data for every game the site knows,
 * so the collection and the wishlist show difficulties and awards as they
 * would. None of it is BoardGameGeek's: a weight is worked out from the id,
 * and the honours are a few made up for the specs that open them. Each game
 * and rulebook names its file as the indexing run records it (#384), at the
 * stand-ins the preview server serves (fixtures/files.ts), with their real
 * sizes and hashes.
 */

/** One approved friend suggestion, as the games query answers it. */
export const SUGGESTION = {
  id: 'sug-0e2e0e2e0e2e',
  game: 'Fixture Quest',
  name: 'Robin',
  note: 'We loved it at game night',
} as const;

/** A made-up weight for a BGG id, 1.0 to 4.9, the same on every run. */
const fixtureWeight = (bggId: number): number => 1 + ((bggId * 7) % 40) / 10;

/**
 * Made-up honours, by BGG id: Ticket to Ride's two wins and a nomination,
 * Azul's win, and Blood on the Clocktower's nominations alone (a wishlist
 * entry's rosette pill).
 */
const HONOURS: Record<number, Array<{ name: string; year: number; result: string }>> = {
  240980: [
    { name: 'Fixture Award Best Party Game', year: 2022, result: 'Nominee' },
    { name: 'Fixture Award Game of the Year', year: 2023, result: 'Nominee' },
  ],
  230802: [{ name: 'Fixture Award Best Abstract Game', year: 2018, result: 'Winner' }],
  9209: [
    { name: 'Spiel des Jahres', year: 2004, result: 'Winner' },
    { name: 'Fixture Award Best Family Game', year: 2004, result: 'Winner' },
    { name: 'Fixture Award Game of the Year', year: 2005, result: 'Nominee' },
  ],
};

const SOURCES = { curated: 'CURATED', friend: 'FRIEND', owner: 'OWNER' } as const;

/** Every rulebook's stand-in, by its key. */
const BOOKS = new Map(
  await Promise.all(
    [...new Set(seed.collection.flatMap((g) => g.rulebooks.map((r) => r.key)))].map(
      async (key) => [key, await rulebookFile(key)] as const,
    ),
  ),
);

/** A game's art as the answer names it. */
const art = (id: string) => ({ url: artPath(id), hash: artFile(id).hash });

/** The seed's collection, as the API answers it, with its files. Its group and kind are plain strings to TypeScript; the API holds them to the app's lists. */
const COLLECTION: AnsweredGame[] = (seed.collection as AnsweredGame[]).map((g) => ({
  ...g,
  art: art(g.id),
  rulebooks: g.rulebooks.map((r) => {
    const file = BOOKS.get(r.key)!;
    return { ...r, url: rulebookPath(r.key), size: file.bytes.length, hash: file.hash };
  }),
}));

/** Every game, through the page's own adapter (src/data/collection.ts). */
const ALL_GAMES = COLLECTION.map(collectionGame);

const ids = [
  ...ALL_GAMES.flatMap((g) => [g, ...(g.subgames ?? [])]).flatMap((t) => (t.bgg === undefined ? [] : [t.bgg])),
  ...seed.wishlist.map((w) => w.bggId),
];

/** Query.games as the stub answers it. */
export const GAMES_ANSWER = {
  games: {
    wishlist: [
      ...seed.wishlist.map((w) => ({
        expands: null,
        year: null,
        suggestedBy: null,
        ...w,
        source: SOURCES[w.source as keyof typeof SOURCES],
        note: '',
        art: art(w.id),
      })),
      {
        id: SUGGESTION.id,
        name: SUGGESTION.game,
        source: 'FRIEND',
        suggestedBy: SUGGESTION.name,
        note: SUGGESTION.note,
        players: '2–4',
        minPlayers: 2,
        maxPlayers: 4,
        dur: '30 min',
        minutes: 30,
        description: 'A made-up game for the end-to-end tests.',
        keywords: ['strategy'],
        section: null,
        expands: null,
        video: null,
        image: null,
        art: null,
        bggId: null,
        year: null,
      },
    ],
    bgg: [...new Set(ids)].map((bggId) => ({
      bggId,
      name: `Game ${bggId}`,
      summary: null,
      weight: fixtureWeight(bggId),
      honours: HONOURS[bggId] ?? [],
    })),
    collection: COLLECTION,
  },
};

/**
 * The games query's answer after the owner moved a wishlist entry (#375):
 * the entry is gone from the wishlist and in the collection's list, last,
 * as the API files it: no write-up, rulebook or game inside it, its short
 * line the description's first sentence, a group and, on its way, a due label.
 * Its art is the one it had on the wishlist, which its row keeps.
 */
export function movedAnswer(
  id: string,
  { status, group, arriving = null }: { status: 'ARRIVING' | 'OWNED'; group: string; arriving?: string | null },
) {
  const w = seed.wishlist.find((entry) => entry.id === id)!;
  return {
    games: {
      ...GAMES_ANSWER.games,
      wishlist: GAMES_ANSWER.games.wishlist.filter((entry) => entry.id !== id),
      collection: [
        ...COLLECTION,
        {
          id: w.id,
          status,
          arriving: status === 'ARRIVING' ? arriving : null,
          group,
          name: w.name,
          players: w.players,
          minPlayers: w.minPlayers,
          maxPlayers: w.maxPlayers,
          dur: w.dur,
          minutes: w.minutes,
          short: w.description.split('. ')[0] + '.',
          description: w.description,
          keywords: w.keywords,
          video: w.video,
          image: w.image,
          art: art(w.id),
          bggId: w.bggId,
          bggSummary: false,
          detail: [],
          houseRules: [],
          rulebooks: [],
          subgames: [],
        },
      ],
    },
  };
}

/**
 * A drafted write-up for Lost Cities, as the API answers draftWriteUp and
 * writeUpDraft (#391): its second section with words the draft's check
 * found in none of its sources.
 */
export const LOST_CITIES_DRAFT = [
  {
    heading: 'The Expeditions',
    body: 'Two players race to fund expeditions to five lost cities, laying cards in rising order. Every card you play is one your rival can no longer use, and every card you hold back may never come again.',
    unsourced: [],
  },
  {
    heading: 'Commit or Hold Back',
    body: 'An expedition costs points before it pays them, so starting one late can sink you. Reiner Knizia’s tension builds to the last card: it is quick, tense and endlessly replayable.',
    unsourced: ['Reiner', 'Knizia'],
  },
];

/**
 * The tools Claude suggested for Lost Cities, as the API answers toolIdeas
 * (#391): one all of which the site could build, and one only part of.
 */
export const LOST_CITIES_IDEAS = [
  {
    id: 1,
    name: 'Expedition tracker',
    does: 'Shows each expedition’s running total as cards are played, so the cost of starting one is never a surprise.',
    how: 'A page with five columns of counters, kept on the device, and a running total under each.',
    possible: 'yes',
    why: 'Totals are the hard part of Lost Cities to keep in your head over a long game.',
  },
  {
    id: 2,
    name: 'Round scorer',
    does: 'Adds up a finished round for both players and keeps the three-round total.',
    how: 'A score pad like the round-by-round card game pads, with a bonus for eight or more cards.',
    possible: 'partly',
    why: 'A full game is three rounds, and the scoring has a bonus that is easy to forget.',
  },
];

/** A games answer with the collection game `id`'s write-up (`detail`) set to `sections`, as publishing one leaves it. */
export function withWriteUp<T extends { games: { collection: Array<{ id: string; detail: unknown[] }> } }>(
  answer: T,
  id: string,
  sections: Array<{ heading: string; body: string }>,
): T {
  const copy = structuredClone(answer);
  for (const g of copy.games.collection) if (g.id === id) g.detail = sections;
  return copy;
}

/** The collection as the page shows it with the stub's answer: each game with its fixture weight and honours. */
function withFixture<T extends { bgg?: number }>(t: T): T {
  if (t.bgg === undefined) return t;
  return { ...t, weight: fixtureWeight(t.bgg), awards: HONOURS[t.bgg] ?? [] };
}
const shown = (games: Game[]): Game[] =>
  games.map((g) => withFixture({ ...g, ...(g.subgames ? { subgames: g.subgames.map(withFixture) } : {}) }));

/** The shelf, and the games on their way, as GamesProvider splits them by status. */
export const GAMES = shown(ALL_GAMES.filter((_, i) => COLLECTION[i].status === 'OWNED'));
export const COMING_SOON = shown(ALL_GAMES.filter((_, i) => COLLECTION[i].status === 'ARRIVING'));

/** The wishlist's entries by name, in the seed's order. */
export const WISHLIST = seed.wishlist;

/** A rulebook's page, as the review shows it: a small WebP, as a data address. */
export const RULEBOOK_PAGE =
  'data:image/webp;base64,UklGRgwFAABXRUJQVlA4IAAFAABQWQCdASpoAeABPrVOo0snJCMhsBIJ8OAWiWdu+F+sA+D98BzOC77QzD/91O4rfoh+ksZWcv/T8CVpFh0QZX8ggyv5BBlfwCsHztsBtCmFPgIM6fAQZ0+AgzppAq1srRMSr+zo6vDqYNK+n3U64l2cmvjVnfFCZD0BL5BBlfyCDK/j/Tm28yCgaJTRNE0TRNE0TRNE0TRNE0TRM90IEdSvlErv2NPd4JfIIMr+QPM+rPz38VdaVUkAzhnPL4P3CUTRNE0TRNE0TRNDA0BSF7DIqjw8N5qsFH0QZX8ggy7LTm28yDtGRsEvkEGV/IIL7hLcG1ITur3UBK5m0KYU98zW9X03rfirrqzyipI5rQKaXTLcDzghxJuSxczpxbAMzzHraCVoDGdPgIM6fAQZ098+YhWX0n5YGMfjR1TWrzFHVzyQxcfsg3/GmgmSWf7TNwjnuBTS6ZbgecEi8lms4XS6Rg03KEx3PvdMB0TNoUwp8BBnTxuZX03rfirrddHVNavMUdXPJDFx+yD+bZS62pQus2MNCvn08JJWMJrux+xSRzWgU0CHimhdShdZsYahLHqFh9kMXH7IYuP2QbrU8XVTHU/3Jk7q91ASuZtCmFPfM1vV9N634q66s8oqSOa0Cml0y3A84IcE6sU7rfAet6h3x0sJa8BBnT4CDOnwEGdPfPmIVl9J+WBjH40dU1q8xR1c8kMXH7IN/xpoJkln+0zcI57gU0umW4HnBIvJZrOF0ukYVseCLAYTTbrVDCnwEGdPgIM4mjriv89/FXW66Oqa1eYo6ueSGLj9kH82ynlQk6fGGTqRu52KSOa0Cml0y3A84JF5KxuLUyhJ0+MMnVCUQj4CDOnwEGdPgIM6a1Kq2ogJ9pfXOZX8ggyv5BBlfw9jpPRJp+rMqWAa0KYU+Agzp8BBnT4CDOnG6zCbzGzJLtVhEtg2wbYNsG2DbBtg2wbtaQAA/v6Ofwoj2qfKESAFF++JK5Urvtbg5Hck2nd+nkdfJIQvXyJrDTocXqQsV5Lek+J6s/dcigSOzJnZv+65FAkdy5M1AoLtQoSN6t5kY6RgoPJBh1DtNUqeTjwBc5AAAfWwkr5okPMNiZbCgD3ZHZ1F+MVmMZf8GD4nes1hRnQo6XWPpdzwzPGpDdxu43cbuN2hgOVgndGUz7h3t3WPPCIwgAOveFO2/pJzxZ3XHeIJczLjttWCQlKzYzL69JJfXpJL6kK8S1RZWN/mFLPNjlrs4KomyJsibImyNf4RZ/qD1gACvqLxuDx6xB0XJdYYBK100sj1BQL8X4SmUlxTlZD32l9Ej5wCz9qO1HajwXcFaOARnAAXAkXRu+sfAQEa+Cbb/s6I9QUC8ge/4xhbGiuH71VomYRgWzlbhZfkD1iDouS6wwj4h/80AoqZLI9QUC/F+EplK8T4tuFpqC+kX+r5WvXXrr1160yIMMr11NC4Ei6N31j4CFvewnBbYSLsplTiYA3BRUydB05LwcgSfrsDD8gesQdFyXWGAdmjIqBvyyPUFAvxfhKZTyfnJDL0ZisLZImx926EFaY4H8D+A1OCiplBOzQxi1skbwxAcrAddDLI9QUC8gAxSyWSJsdXiMAg3g05WQsAGifwBFF8oo6syEtLFS4GqXRMdevKv4fFtCbffjPrrOs6zrOs6zrOs6zrOs6zrOs6zWZ1U3KL3iu9IzFdrypobAAAAAAAAA==';

/** What the preview job left of a rulebook found for Lost Cities, as the owner's review query answers it. */
export const LOST_CITIES_REVIEW = {
  waiting: true,
  url: 'https://www.example-publisher.test/lost-cities-rules.pdf',
  host: 'www.example-publisher.test',
  publisher: 'Kosmos',
  sourceWords: "The publisher's own site",
  pages: 8,
  size: 1_258_291,
  hash: 'abcdef012345',
  pictures: [RULEBOOK_PAGE, RULEBOOK_PAGE, RULEBOOK_PAGE],
  checks: [
    { label: 'Source', ok: true, note: 'the publisher' },
    { label: 'Right game', ok: true, note: 'The cover says Lost Cities.' },
    { label: 'Right edition', ok: true, note: 'The two-player card game, current edition.' },
    { label: 'English', ok: true, note: 'English throughout.' },
    { label: 'Full rules', ok: true, note: 'All eight pages of rules, with examples.' },
  ],
};
