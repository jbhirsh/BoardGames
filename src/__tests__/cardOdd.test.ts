// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Drafted } from '../../api/_lib/cardDraft';
import { oddDrafts } from '../../api/_lib/cardOdd';
import { main, oddBlocks } from '../../scripts/odd-cards';

// What a Generate leaves for the owner to look at (api/_lib/cardOdd.ts, scripts/odd-cards.ts).

const src = (quote: string) => ({ book: 1, page: 1, quote });
const rule = (end: boolean) => ({
  id: 'r1',
  text: 'x',
  counts: null,
  end,
  sources: [src('The game ends at 30 points.')],
});
const scoreboard = (over: Record<string, unknown> = {}) =>
  ({
    type: 'scoreboard',
    target: 30,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    targetByCount: null,
    tokens: null,
    sources: [src('The game ends at 30 points.')],
    ...over,
  }) as NonNullable<Drafted['cards']['calculator']>;

describe('oddDrafts', () => {
  it('has nothing for a whole draft', () => {
    expect(
      oddDrafts({ scoring: { rules: [rule(true)] }, calculator: scoreboard() }, [], ['scoring', 'calculator']),
    ).toEqual([]);
  });
  it('has nothing when one of several rules says when the game ends', () => {
    const rules = [rule(false), { ...rule(true), id: 'r2' }];
    expect(oddDrafts({ scoring: { rules }, calculator: scoreboard() }, [], ['scoring', 'calculator'])).toEqual([]);
  });
  it('holds a team game’s target and a hands calculator’s rounds to their quotes', () => {
    const teams = {
      type: 'teams',
      target: 25,
      turnSeconds: null,
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds: [],
      names: null,
      bands: null,
      twoPlayer: null,
      sources: [src('First to 30 wins.')],
    } as unknown as NonNullable<Drafted['cards']['calculator']>;
    expect(oddDrafts({ calculator: teams }, [], ['calculator'])).toEqual(["the calculator's quote never states 25"]);
    const hands = {
      type: 'hands',
      target: 5,
      rounds: 7,
      sources: [src('Play to 5 points.')],
    } as unknown as NonNullable<Drafted['cards']['calculator']>;
    expect(oddDrafts({ calculator: hands }, [], ['calculator'])).toEqual(["the calculator's quote never states 7"]);
    const open = { ...hands, target: null, rounds: null } as unknown as NonNullable<Drafted['cards']['calculator']>;
    expect(oddDrafts({ calculator: open }, [], ['calculator'])).toEqual([]);
  });
  it('takes a calculator’s figure from any of its quotes', () => {
    const two = scoreboard({ target: 30, start: 5, sources: [src('Start at 5.'), src('The game ends at 30 points.')] });
    expect(oddDrafts({ calculator: two }, [], ['calculator'])).toEqual([]);
  });
  it('flags scoring rules that never say when the game ends', () => {
    expect(oddDrafts({ scoring: { rules: [rule(false)] }, calculator: scoreboard() }, [])).toEqual([
      'the scoring rules never say when the game ends',
    ]);
  });
  it('flags a part asked for and missing', () => {
    expect(oddDrafts({}, [], ['scoring', 'calculator'])).toEqual(['no scoring rules', 'no calculator']);
    expect(oddDrafts({}, [], ['setup'])).toEqual([]);
  });
  it('flags a calculator whose quote does not state its target, start or count', () => {
    expect(oddDrafts({ calculator: scoreboard({ start: 1 }) }, [], ['calculator'])).toEqual([
      "the calculator's quote never states 1",
    ]);
    expect(oddDrafts({ calculator: scoreboard({ target: 40 }) }, [], ['calculator'])).toEqual([
      "the calculator's quote never states 40",
    ]);
  });
  it('holds a team game’s turns to its quote only as the usual three', () => {
    const teams = {
      type: 'teams',
      target: null,
      turnSeconds: null,
      unit: 'points',
      turns: 3,
      turnsLabel: 'Turns each',
      kinds: [],
      names: null,
      bands: null,
      twoPlayer: null,
      sources: [src('No numbers here.')],
    } as unknown as NonNullable<Drafted['cards']['calculator']>;
    expect(oddDrafts({ calculator: teams }, [], ['calculator'])).toEqual([]);
  });
  it('flags a scoreboard that ends nowhere, and not one with a target or rounds', () => {
    const none = oddDrafts({ calculator: scoreboard({ target: null, rounds: null }) }, [], ['calculator']);
    expect(none).toEqual(['the scoreboard has no target and no rounds, so nothing ends it']);
    expect(
      oddDrafts(
        { calculator: scoreboard({ target: null, rounds: 4, sources: [src('Play 4 rounds.')] }) },
        [],
        ['calculator'],
      ),
    ).toEqual([]);
    expect(oddDrafts({ calculator: scoreboard({ target: 30, rounds: null }) }, [], ['calculator'])).toEqual([]);
  });
  it('lists every line left out with its reason', () => {
    const left = [{ kind: 'setup' as const, text: 'Deal 9.', reason: 'its 9 is not in its quote' }];
    expect(oddDrafts({}, left, [])).toEqual(['setup line left out (its 9 is not in its quote): Deal 9.']);
  });
  it('leaves a none or needs-custom calculator to its own text', () => {
    expect(oddDrafts({ calculator: { type: 'none', why: 'A party game.', sources: [] } }, [], ['calculator'])).toEqual(
      [],
    );
  });
});

describe('oddBlocks and the script', () => {
  const rows = [
    { game: 'Azul', part: '', kind: 'scoring', body: { rules: [rule(false)] } },
    { game: 'Azul', part: '', kind: 'calculator', body: scoreboard() },
    { game: 'Azul', part: '', kind: 'setup', body: { counts: [2], levels: false, lines: [] } },
    { game: 'Azul', part: '', kind: 'unknown', body: {} },
    { game: 'Dominion', part: 'intrigue', kind: 'scoring', body: { rules: [rule(false)] } },
    { game: 'Ok', part: '', kind: 'scoring', body: { rules: [rule(true)] } },
  ];
  it('names each game and part with something odd, once', () => {
    expect(oddBlocks(rows)).toEqual([
      'Azul\n  - the scoring rules never say when the game ends',
      'Dominion (intrigue)\n  - the scoring rules never say when the game ends\n  - no calculator',
      'Ok\n  - no calculator',
    ]);
  });
  /** What the script prints for `rows` in a file, and its exit code. */
  const run = (rows: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), 'odd-cards-'));
    const file = join(dir, 'rows.json');
    writeFileSync(file, JSON.stringify(rows));
    try {
      return { out: execFileSync('node', ['scripts/odd-cards.ts', file], { encoding: 'utf8' }), code: 0 };
    } catch (err) {
      const e = err as { stdout: string; status: number };
      return { out: e.stdout, code: e.status };
    }
  };
  it('prints them from a file and exits 1', () => {
    expect(run(rows)).toEqual({ out: oddBlocks(rows).join('\n\n') + '\n', code: 1 });
  });
  it('says there are none and exits 0', () => {
    expect(run([rows[5], { ...rows[1], game: 'Ok' }])).toEqual({ out: 'No odd drafts.\n', code: 0 });
  });
  it('answers in process: the blocks and 1, none and 0, or usage and 2', () => {
    const read = (json: unknown) => (file: string) => (file === 'rows.json' ? JSON.stringify(json) : '');
    expect(main('rows.json', read(rows))).toEqual({ out: oddBlocks(rows).join('\n\n'), code: 1 });
    expect(main('rows.json', read([]))).toEqual({ out: 'No odd drafts.', code: 0 });
    expect(main(undefined, read([]))).toEqual({ out: 'usage: node scripts/odd-cards.ts rows.json', code: 2 });
  });
  it('asks for a file', () => {
    expect(() => execFileSync('node', ['scripts/odd-cards.ts'], { encoding: 'utf8', stdio: 'pipe' })).toThrow(/usage/);
  });
});
