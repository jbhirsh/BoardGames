// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { draftFrom, DraftRefused } from '../../api/_lib/writeUpRun';
import type { DraftReply, WriteUpSource } from '../../api/_lib/writeUp';

// Draft request and refusals (writeUpRun.ts), shared by Draft and fill-in;
// site answers: writeUpApi.test.ts.

const SOURCE: WriteUpSource = {
  name: 'Azul',
  players: '2–4',
  dur: '30–45 min',
  description: 'Tile drafting in a palace.',
  rulebooks: [],
};
const ANSWER = JSON.stringify({
  sections: [{ heading: 'The Palace', body: 'Draft tiles and build the palace wall.' }],
});
const reply = (over: Partial<DraftReply> = {}): DraftReply => ({
  text: ANSWER,
  stop: 'end_turn',
  refusal: null,
  ...over,
});

async function refusal(run: Promise<unknown>): Promise<DraftRefused> {
  const err = await run.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(err instanceof DraftRefused)) throw new Error('expected a refusal');
  return err;
}

describe('draftFrom', () => {
  it('answers the sections and what in them no source holds', async () => {
    const drafted = await draftFrom(() => Promise.resolve(reply()), SOURCE);
    expect(drafted.sections).toEqual([{ heading: 'The Palace', body: 'Draft tiles and build the palace wall.' }]);
    expect(drafted.unsourced).toEqual([[]]);
    // The test's answer has no one-line description: none, and the reason.
    expect([drafted.short, drafted.shortNote]).toEqual([null, 'Claude gave no one-line description']);
  });

  it('answers the one-line description too, and drops one that breaks the rules without refusing the draft', async () => {
    const line = 'Draft coloured tiles to build a palace wall, scoring as you place them.';
    const text = (short: string) =>
      JSON.stringify({ short, sections: (JSON.parse(ANSWER) as { sections: unknown }).sections });
    const good = await draftFrom(() => Promise.resolve(reply({ text: text(line) })), SOURCE);
    expect([good.short, good.shortNote]).toEqual([line, null]);
    const bad = await draftFrom(() => Promise.resolve(reply({ text: text('Too short.') })), SOURCE);
    expect(bad.sections).toHaveLength(1);
    expect([bad.short, bad.shortNote]).toEqual([null, 'the one-line description is not 60 to 78 characters']);
  });

  it('gives Claude what is left of one budget, the retry included', async () => {
    const asked: number[] = [];
    let clock = 1000;
    let tries = 0;
    await draftFrom(
      (_, timeoutMs) => {
        asked.push(timeoutMs);
        clock += 300;
        if (++tries === 1) return Promise.reject(Object.assign(new Error('overloaded'), { status: 529 }));
        return Promise.resolve(reply());
      },
      SOURCE,
      { now: () => clock, budgetMs: 1000 },
    );
    expect(asked).toEqual([1000, 700]);
  });

  it.each([['NO_SOURCES', 409, 'No draft: the game has neither a rulebook nor a description.']] as const)(
    'refuses a game with nothing to draft from as %s',
    async (code, status, line) => {
      const err = await refusal(draftFrom(() => Promise.resolve(reply()), { ...SOURCE, description: ' ' }));
      expect([err.code, err.status, err.line]).toEqual([code, status, line]);
    },
  );

  it('refuses a spent cap, a timeout, a declined and a cut-off or unusable answer, each in a line', async () => {
    const spent = await refusal(
      draftFrom(() => {
        return Promise.reject(Object.assign(new Error('cap'), { type: 'billing_error' }));
      }, SOURCE),
    );
    expect([spent.code, spent.status, spent.line]).toEqual([
      'SPEND_LIMIT',
      429,
      "No draft: Claude's spend cap is reached.",
    ]);
    expect(spent.notice?.message).toMatch(/spend cap/);

    const slow = await refusal(
      draftFrom(() => {
        return Promise.reject(Object.assign(new Error('slow'), { name: 'APIConnectionTimeoutError' }));
      }, SOURCE),
    );
    expect([slow.code, slow.status, slow.line]).toEqual(['MODEL_TIMEOUT', 504, 'No draft: Claude took too long.']);

    const declined = await refusal(
      draftFrom(() => Promise.resolve(reply({ stop: 'refusal', refusal: 'cyber' })), SOURCE),
    );
    expect([declined.code, declined.line]).toEqual(['MODEL_REFUSED', 'No draft: Claude declined to write one.']);
    expect(declined.notice?.tags).toEqual({ refusal_category: 'cyber' });

    const cut = await refusal(draftFrom(() => Promise.resolve(reply({ stop: 'max_tokens' })), SOURCE));
    expect([cut.code, cut.line]).toEqual([
      'DRAFT_UNUSABLE',
      "No draft: Claude's answer couldn't be used (it stopped early (max_tokens)).",
    ]);
    const junk = await refusal(draftFrom(() => Promise.resolve(reply({ text: 'not json' })), SOURCE));
    expect(junk.code).toBe('DRAFT_UNUSABLE');
  });

  it('passes any other failure through', async () => {
    await expect(
      draftFrom(() => {
        return Promise.reject(new Error('boom'));
      }, SOURCE),
    ).rejects.toThrow('boom');
  });
});
