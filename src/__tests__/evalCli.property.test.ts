// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { claudeSignIn } from '../../eval/cli';

// The environment is whatever the shell, .env.local or the workflow set.

const NAMES = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_FEDERATION_RULE_ID',
  'ANTHROPIC_ORGANIZATION_ID',
  'ANTHROPIC_IDENTITY_TOKEN_FILE',
  'ANTHROPIC_IDENTITY_TOKEN',
  'OTHER',
];
const env = fc.dictionary(fc.constantFrom(...NAMES), fc.option(fc.string(), { nil: undefined }));

describe('claudeSignIn, for any environment', () => {
  it('never throws, and names one way in or none', async () => {
    await fc.assert(
      fc.property(env, (e) => {
        expect([null, 'api key', 'workload identity']).toContain(claudeSignIn(e));
      }),
    );
  });

  it('prefers a key whenever one is set, and finds none without one or the rule, organization and token', async () => {
    await fc.assert(
      fc.property(env, (e) => {
        const way = claudeSignIn(e);
        if (e.ANTHROPIC_API_KEY) expect(way).toBe('api key');
        const federated =
          !!e.ANTHROPIC_FEDERATION_RULE_ID &&
          !!e.ANTHROPIC_ORGANIZATION_ID &&
          !!(e.ANTHROPIC_IDENTITY_TOKEN_FILE || e.ANTHROPIC_IDENTITY_TOKEN);
        if (!e.ANTHROPIC_API_KEY && !federated) expect(way).toBeNull();
        if (!e.ANTHROPIC_API_KEY && federated) expect(way).toBe('workload identity');
      }),
    );
  });
});
