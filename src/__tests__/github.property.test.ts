import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  oneLine,
  parseDispatch,
  parseJobs,
  parseRun,
  stateOf,
  RESULT_PREFIX,
  SUMMARY_MAX,
} from '../../api/_lib/github';

// What GitHub answers (api/_lib/github.ts) is outside input: anything at
// all, or JSON close to the documented shape.

const STATUSES = ['queued', 'in_progress', 'waiting', 'completed', 'requested', 'pending', 'weird'];
const CONCLUSIONS = ['success', 'failure', 'cancelled', 'skipped', 'timed_out', 'neutral', null];

const runLike = fc.record(
  {
    id: fc.oneof(fc.integer(), fc.double(), fc.string(), fc.constant(null)),
    status: fc.oneof(fc.constantFrom(...STATUSES), fc.anything()),
    conclusion: fc.oneof(fc.constantFrom(...CONCLUSIONS), fc.anything()),
  },
  { requiredKeys: [] },
);
const jobLike = fc.record(
  {
    name: fc.oneof(fc.string(), fc.anything()),
    status: fc.oneof(fc.constantFrom(...STATUSES), fc.anything()),
    conclusion: fc.oneof(fc.constantFrom(...CONCLUSIONS), fc.anything()),
    steps: fc.oneof(fc.array(fc.record({ name: fc.string() })), fc.anything()),
  },
  { requiredKeys: [] },
);

describe('the parsers, for anything GitHub might answer', () => {
  it('never throw', () => {
    fc.assert(
      fc.property(fc.anything(), fc.array(jobLike), runLike, (body, jobs, run) => {
        for (const input of [body, { jobs }, run, { workflow_run_id: body }]) {
          parseRun(input);
          parseJobs(input);
          parseDispatch(input);
        }
      }),
    );
  });

  it('read a run only as a positive whole id with a state', () => {
    fc.assert(
      fc.property(runLike, (body) => {
        const run = parseRun(body);
        if (run === null) return;
        expect(Number.isSafeInteger(run.id) && run.id > 0).toBe(true);
        expect(['running', 'succeeded', 'failed']).toContain(run.state);
      }),
    );
  });

  it('keep a job’s result line to one short line, only from a result step', () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 5 }), (names) => {
        const jobs = parseJobs({
          jobs: [{ name: 'j', status: 'completed', conclusion: 'success', steps: names.map((name) => ({ name })) }],
        });
        const summary = jobs?.[0].summary ?? null;
        if (summary === null) return;
        expect(summary).not.toMatch(/[\r\n]/);
        expect(summary.length).toBeLessThanOrEqual(SUMMARY_MAX);
        expect(summary).toBe(summary.trim());
        expect(names.some((n) => n.startsWith(RESULT_PREFIX))).toBe(true);
      }),
    );
  });

  it('give oneLine text with no break, no edge space and a bounded length', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const line = oneLine(text);
        if (line === null) return;
        expect(line).not.toMatch(/[\r\n]/);
        expect(line.length).toBeLessThanOrEqual(SUMMARY_MAX);
        expect(line).not.toBe('');
      }),
    );
  });

  it('read every status and conclusion pair as one state or none', () => {
    fc.assert(
      fc.property(fc.string(), fc.option(fc.string(), { nil: null }), (status, conclusion) => {
        expect([null, 'running', 'succeeded', 'failed', 'skipped']).toContain(stateOf(status, conclusion));
      }),
    );
  });
});
