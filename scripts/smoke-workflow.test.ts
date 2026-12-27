// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSchema, parse, validate } from 'graphql';
import { describe, it, expect } from 'vitest';

// smoke.yml's probe script, run as the workflow runs it, against a `curl` that answers from here.

const workflow = readFileSync(new URL('../.github/workflows/smoke.yml', import.meta.url), 'utf8');

/** The `run: |` block of the API probe's step, dedented. */
function probeScript(): string {
  const step = workflow.slice(workflow.indexOf("- name: Probe the GraphQL API's"));
  const lines = step.slice(step.indexOf('run: |\n') + 'run: |\n'.length).split('\n');
  const indent = lines[0]!.search(/\S/);
  return lines.map((line) => line.slice(indent)).join('\n');
}

const PDF = 'https://store1.public.blob.vercel-storage.com/rules/azul.pdf';
const GAMES = {
  data: { games: { wishlist: [{ id: 'w' }], collection: [{ id: 'azul', rulebooks: [{ url: PDF }] }] } },
};

// Writes its arguments to `calls`, one call a line, and answers by address.
const FAKE_CURL = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const dir = process.env.FAKE_DIR;
fs.appendFileSync(dir + '/calls', JSON.stringify(args) + '\\n');
const url = args.find((a) => a.startsWith('https://'));
const data = args.includes('-d') ? args[args.indexOf('-d') + 1] : '';
let code = 200;
let body = '';
if (url.includes('.blob.')) code = Number(process.env.PDF_STATUS);
else if (url.includes('operationName=Games')) body = process.env.GAMES;
else if (url.endsWith('/api/auth/ok')) body = '{"ok":true}';
else if (data.includes('askRules')) { code = 404; body = 'Rules not found'; }
else if (data.includes('wishlistVotes')) body = '{"data":{"wishlistVotes":{"counts":[]}}}';
else body = '{"data":{"session":{"admin":false}}}';
if (args.includes('-o')) fs.writeFileSync(args[args.indexOf('-o') + 1], body);
process.stdout.write(String(code));
`;

function smoke({ games = GAMES as unknown, pdfStatus = 200 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'smoke-'));
  writeFileSync(join(dir, 'curl'), FAKE_CURL);
  chmodSync(join(dir, 'curl'), 0o755);
  writeFileSync(join(dir, 'run.sh'), probeScript());
  const run = spawnSync('bash', ['run.sh'], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      PATH: `${dir}:${process.env['PATH']}`,
      FAKE_DIR: dir,
      GAMES: JSON.stringify(games),
      PDF_STATUS: String(pdfStatus),
      TARGET_URL: 'https://preview-1.vercel.app',
      ENVIRONMENT: 'Preview',
      GITHUB_EVENT_NAME: 'deployment_status',
      VERCEL_BYPASS: 'bypass-secret',
    },
  });
  const calls = readFileSync(join(dir, 'calls'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as string[]);
  execFileSync('rm', ['-rf', dir]);
  return { status: run.status, output: run.stdout + run.stderr, calls };
}

describe('the deployment smoke test', () => {
  it('passes, reading one rulebook file by its headers alone, with no secret sent to the store', () => {
    const { status, output, calls } = smoke();
    expect(output).not.toContain('::error::');
    expect(status).toBe(0);
    const toStore = calls.filter((args) => args.some((a) => a.includes('.blob.')));
    expect(toStore).toHaveLength(1);
    expect(toStore[0]).toContain('-I');
    expect(toStore[0]).toContain(PDF);
    expect(toStore[0]!.join(' ')).not.toContain('bypass-secret');
  });

  it('fails on an empty collection', () => {
    const { status, output } = smoke({ games: { data: { games: { wishlist: [], collection: [] } } } });
    expect(status).toBe(1);
    expect(output).toContain('games smoke test failed');
  });

  it('asks a games query the schema accepts', () => {
    const url = new URL(
      smoke()
        .calls.flat()
        .find((a) => a.includes('operationName=Games'))!,
    );
    const schema = buildSchema(readFileSync(new URL('../api/_schema.graphql', import.meta.url), 'utf8'));
    expect(validate(schema, parse(url.searchParams.get('query')!))).toEqual([]);
  });

  it('fails when the rulebook file does not answer', () => {
    const { status, output } = smoke({ pdfStatus: 403 });
    expect(status).toBe(1);
    expect(output).toContain('rulebook file smoke test failed (HTTP 403)');
  });

  it('fails when no game has a rulebook file', () => {
    const { status, output } = smoke({
      games: { data: { games: { wishlist: [], collection: [{ id: 'uno', rulebooks: [] }] } } },
    });
    expect(status).toBe(1);
    expect(output).toContain('no rulebook file in the games answer');
  });
});
