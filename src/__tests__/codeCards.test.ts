// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CODE_SCORE_PADS,
  CODE_SCORE_PAD_PARTS,
  CODE_SETUP_GAMES,
  CODE_SETUP_PARTS,
  codeHasPart as serverHas,
} from '../../api/_lib/codeCards';
import { codeHasPart } from '../data/codeCards';
import { SCORE_CALCULATORS, SCORE_PAD_KEYS } from '../data/scoreCalculators';
import { SETUP_GAMES } from '../data/setup';

// The parts written in code win over a database card, and the API (which can't
// import the page's data) keeps its own list: the two must say the same.

describe('the parts written in code', () => {
  it('are the same lists on the server as in the page’s data', () => {
    // A card's own tabs (`catan.cities-and-knights`) are not games.
    expect([...CODE_SETUP_GAMES].toSorted()).toEqual(SETUP_GAMES.filter((s) => !s.includes('.')).toSorted());
    expect([...CODE_SCORE_PADS].toSorted()).toEqual([...SCORE_CALCULATORS].toSorted());
  });

  it('name the same sub-games and tabs on the server as in the page’s data', () => {
    expect([...CODE_SETUP_PARTS].toSorted()).toEqual(SETUP_GAMES.filter((s) => s.includes('.')).toSorted());
    expect([...CODE_SCORE_PAD_PARTS].toSorted()).toEqual(SCORE_PAD_KEYS.filter((s) => s.includes('/')).toSorted());
  });

  it('answer the same for every part, under both of its key spellings', () => {
    for (const key of [
      ...SETUP_GAMES.filter((s) => s.includes('.')),
      ...SCORE_PAD_KEYS.filter((s) => s.includes('/')),
    ]) {
      const [slug, part] = key.split(/[./]/) as [string, string];
      for (const kind of ['setup', 'scoring', 'calculator'] as const) {
        expect(serverHas(slug, kind, part), `${key} ${kind}`).toBe(codeHasPart(slug, kind, part));
      }
      expect(codeHasPart(slug, key.includes('.') ? 'setup' : 'scoring', part), key).toBe(true);
    }
    expect(codeHasPart('catan', 'setup', 'no-such-tab')).toBe(false);
  });

  it('answer the same for every part of every game that has one', () => {
    for (const slug of new Set([...SETUP_GAMES.filter((s) => !s.includes('.')), ...SCORE_CALCULATORS, 'a-new-game']))
      for (const kind of ['setup', 'scoring', 'calculator', 'howto'] as const)
        expect(serverHas(slug, kind), `${slug} ${kind}`).toBe(codeHasPart(slug, kind));
  });
});
