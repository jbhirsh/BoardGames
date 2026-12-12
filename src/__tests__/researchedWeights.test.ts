// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';

// drizzle/0011 sets the owner's researched difficulties with UPDATEs by slug:
// a slug that names no game would silently change nothing, so each one is
// held to the collection the site was imported from.
const sql = readFileSync('drizzle/0011_complex_wilson_fisk.sql', 'utf8');
const updates = [...sql.matchAll(/UPDATE `(games|sub_games)` SET `weight` = ([\d.]+) WHERE (.*?);/g)];

describe('researched weights migration', () => {
  it('sets a weight on the BGG scale for each game or game inside one that the collection has', () => {
    expect(updates.length).toBeGreaterThan(0);
    for (const [, table, weight, where] of updates) {
      expect(Number(weight)).toBeGreaterThanOrEqual(1);
      expect(Number(weight)).toBeLessThanOrEqual(5);
      const id = /`id` = '([^']+)'/.exec(where)?.[1];
      const gameId = /`game_id` = '([^']+)'/.exec(where)?.[1] ?? id;
      const game = seed.collection.find((g) => g.id === gameId);
      expect(game, where).toBeDefined();
      if (table === 'sub_games') {
        const slug = /`slug` = '([^']+)'/.exec(where)?.[1];
        expect(
          game?.subgames?.some((s) => s.slug === slug),
          where,
        ).toBe(true);
      }
    }
  });
});
