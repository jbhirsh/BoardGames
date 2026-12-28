// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oddBlocks } from '../../scripts/odd-cards';

// scripts/odd-cards.ts, run by Node as a person runs it.

describe('the odd-cards script', () => {
  const sources = [{ book: 1, page: 1, quote: 'The game ends at 30 points.' }];
  const scoring = (end: boolean) => ({ rules: [{ id: 'r1', text: 'x', counts: null, end, sources }] });
  const scoreboard = {
    type: 'scoreboard',
    target: 30,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    targetByCount: null,
    tokens: null,
    sources,
  };
  const rows = [
    { game: 'Azul', part: '', kind: 'scoring', body: scoring(false) },
    { game: 'Azul', part: '', kind: 'calculator', body: scoreboard },
    { game: 'Dominion', part: 'intrigue', kind: 'scoring', body: scoring(false) },
  ];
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
    expect(run([{ ...rows[0], body: scoring(true) }, rows[1]])).toEqual({ out: 'No odd drafts.\n', code: 0 });
  });
  it('asks for a file', () => {
    expect(() => execFileSync('node', ['scripts/odd-cards.ts'], { encoding: 'utf8', stdio: 'pipe' })).toThrow(/usage/);
  });
});
