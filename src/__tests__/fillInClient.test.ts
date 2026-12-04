import { afterEach, describe, expect, it, vi } from 'vitest';
import { approveRulebook, loadReview, loadRun, startRun, turnDownRulebook } from '../client/fillInApi';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The client side of Find rulebook (#391, #456): each call resolves to data or
// the API's own words, and a review with nothing to look at is none.

afterEach(() => vi.restoreAllMocks());

const run = (state: string) => ({
  available: true,
  state,
  url: null,
  jobs: [{ name: 'preview', state, summary: 'x' }],
});
const review = {
  waiting: true,
  url: 'https://example.test/rules.pdf',
  host: 'example.test',
  publisher: 'Kosmos',
  sourceWords: 'The publisher',
  pages: 8,
  size: 2048,
  hash: 'abc',
  pictures: ['data:image/webp;base64,AA=='],
  checks: [{ label: 'Source', ok: true, note: 'Publisher' }],
};

describe('the fill-in client', () => {
  it('reads and starts a run, naming its states in lower case', async () => {
    const spy = stubGraphql({
      FillInRun: () => ({ fillInRun: run('SUCCEEDED') }),
      StartFillIn: () => ({ startFillIn: { ...run('RUNNING'), url: 'https://github.com/x/runs/1' } }),
    });
    expect(await loadRun('azul')).toEqual({
      ok: true,
      data: {
        available: true,
        state: 'succeeded',
        url: null,
        jobs: [{ name: 'preview', state: 'succeeded', summary: 'x' }],
      },
    });
    const started = await startRun('azul', true);
    expect(started).toMatchObject({ ok: true, data: { state: 'running', url: 'https://github.com/x/runs/1' } });
    expect(operations(spy).at(-1)?.variables).toEqual({ id: 'azul', toolsOnly: true });
    await startRun('azul');
    expect(operations(spy).at(-1)?.variables).toEqual({ id: 'azul' });
  });

  it('hands back the API’s words when a call is refused', async () => {
    stubGraphql({
      FillInRun: () => gqlError('Not allowed', 'FORBIDDEN', 403),
      StartFillIn: () => gqlError('Busy', 'CONFLICT', 409),
    });
    expect(await loadRun('azul')).toMatchObject({ ok: false, error: 'Not allowed' });
    expect(await startRun('azul')).toMatchObject({ ok: false, error: 'Busy' });
  });

  it('reads a review, and says none when a part of it is missing', async () => {
    let answer: Record<string, unknown> = review;
    stubGraphql({ RulebookReview: () => ({ rulebookReview: answer }) });
    expect(await loadReview('azul')).toMatchObject({ ok: true, data: { host: 'example.test', pages: 8, size: 2048 } });
    answer = { ...review, pages: null, size: null };
    expect(await loadReview('azul')).toMatchObject({ ok: true, data: { pages: 0, size: 0 } });
    answer = { ...review, waiting: false };
    expect(await loadReview('azul')).toEqual({ ok: true, data: null });
    answer = { ...review, pictures: [] };
    expect(await loadReview('azul')).toEqual({ ok: true, data: null });
  });

  it('says why a review could not be read', async () => {
    stubGraphql({ RulebookReview: () => gqlError('No run', 'NOT_FOUND', 404) });
    expect(await loadReview('azul')).toMatchObject({ ok: false, error: 'No run' });
  });

  it('approves and turns down by the PDF’s hash, and relays a refusal', async () => {
    const spy = stubGraphql({
      ApproveRulebook: () => ({ approveRulebook: run('SUCCEEDED') }),
      TurnDownRulebook: () => gqlError('Gone', 'REVIEW_GONE', 409),
    });
    expect(await approveRulebook('azul', 'abc')).toMatchObject({ ok: true, data: { state: 'succeeded' } });
    expect(operations(spy).at(-1)?.variables).toEqual({ id: 'azul', hash: 'abc' });
    expect(await turnDownRulebook('azul', 'abc')).toMatchObject({ ok: false, error: 'Gone', code: 'REVIEW_GONE' });
  });
});
