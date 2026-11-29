import { describe, expect, it } from 'vitest';
import seed from '../../data/seed.json';
import { ALL_GAMES } from '../data/games';
import type { Game } from '../data/types';

/**
 * data/seed.json's `collection` is src/data/games.ts's games in the games
 * query's answer shape (#376), which `npm run db:seed` imports. Until the
 * page reads the collection from the query and games.ts goes (#376's
 * second PR, which deletes this test), both exist, and this keeps them
 * equal: a change to one without the other fails here.
 */

const keyOf = (pdf: string) => pdf.replace(/^\/rules\/(.*)\.pdf$/, '$1');

/** A game's rulebooks as the answer lists them: its own, its further ones, then each game inside it's. */
function rulebooksOf(g: Game) {
  return [
    ...(g.rules ? [{ key: keyOf(g.rules), sub: null, slug: null, label: g.rulesLabel ?? null }] : []),
    ...(g.moreRules ?? []).map((r) => ({ key: keyOf(r.pdf), sub: null, slug: r.slug, label: r.label })),
    ...(g.subgames ?? []).flatMap((s) => [
      ...(s.rules ? [{ key: keyOf(s.rules), sub: s.slug, slug: null, label: s.rulesLabel ?? null }] : []),
      ...(s.moreRules ?? []).map((r) => ({ key: keyOf(r.pdf), sub: s.slug, slug: r.slug, label: r.label })),
    ]),
  ];
}

/** A compiled game as the games query answers it. */
const answered = (g: Game) => ({
  id: g.slug,
  status: g.arriving ? 'ARRIVING' : 'OWNED',
  arriving: g.arriving ?? null,
  group: g.group,
  name: g.name,
  players: g.players,
  minPlayers: g.min,
  maxPlayers: g.max,
  dur: g.dur,
  minutes: g.mins,
  short: g.short,
  description: g.desc,
  keywords: g.kw,
  video: g.yt,
  image: g.img,
  bggId: g.bgg ?? null,
  bggSummary: g.bggSummary ?? false,
  detail: g.detail,
  houseRules: g.houseRules ?? [],
  rulebooks: rulebooksOf(g),
  subgames: (g.subgames ?? []).map((s) => ({
    slug: s.slug,
    kind: s.kind,
    name: s.name,
    players: s.players,
    minPlayers: s.min,
    maxPlayers: s.max,
    dur: s.dur,
    minutes: s.mins,
    short: s.short,
    description: s.desc ?? null,
    video: s.yt,
    bggId: s.bgg ?? null,
    detail: s.detail ?? [],
  })),
});

describe("the seed's collection", () => {
  it('is src/data/games.ts, game for game in its order, in the answer shape', () => {
    expect(seed.collection).toEqual(ALL_GAMES.map(answered));
  });
});
