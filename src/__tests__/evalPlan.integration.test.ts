// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runClaude } from '../../eval/plan';

// eval/plan.ts's one real program: a script named `claude` stands in for Claude's own.

describe('runClaude', () => {
  /** A folder whose `claude` is this shell script, alone on the PATH. */
  const withClaude = async (script: string) => {
    const dir = await mkdtemp(join(tmpdir(), 'claude-'));
    await writeFile(join(dir, 'claude'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    return { cwd: dir, env: { PATH: `${dir}:/bin:/usr/bin` }, timeout: 10_000 };
  };
  it('sends the prompt on its input and resolves to what it printed', async () => {
    expect(await runClaude([], 'hello', await withClaude('cat'))).toBe('hello');
  });
  it('says what claude said when it ends badly, on either stream', async () => {
    await expect(runClaude([], '', await withClaude('echo over the limit; exit 1'))).rejects.toThrow(
      'claude ended with 1: over the limit',
    );
    await expect(runClaude([], '', await withClaude('echo no login >&2; exit 2'))).rejects.toThrow('no login');
  });
  it('says so when it is stopped, and when claude is not there', async () => {
    await expect(runClaude([], '', { ...(await withClaude('exec tail -f /dev/null')), timeout: 20 })).rejects.toThrow(
      'no code',
    );
    await expect(runClaude([], '', { cwd: tmpdir(), env: { PATH: '/nowhere' }, timeout: 10 })).rejects.toThrow(
      'claude',
    );
  });
});
