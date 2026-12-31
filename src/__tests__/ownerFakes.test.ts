// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Route } from '@playwright/test';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { becomeOwner, visitor } from '../../e2e/coverage/owner-fakes';

/** The operations the owner stubs leave to others: a visitor's, the emailed links' and the e2e fixtures'. */
const NOT_HERS = [
  'AddPollGame',
  'ApprovedCards',
  'DecideByLink',
  'EmailedSuggestion',
  'Games',
  'SearchPollGames',
  'SetBallot',
  'SuggestGame',
  'Vote',
  'WishlistVotes',
  // e2e/fixtures.ts answers these, and an owner stub would hide its answer.
  'BoxArtCovers',
  'CampaignPictures',
  'KingdomPictures',
  'RulePictures',
  'ToolIdeas',
];

const operations = readdirSync(path.resolve('src/client/operations')).flatMap((file) =>
  [...readFileSync(path.resolve('src/client/operations', file), 'utf8').matchAll(/^(?:query|mutation) (\w+)/gm)].map(
    (found) => found[1],
  ),
);

/** A page that keeps its routes, newest first as Playwright asks them. */
const routes: ((route: Route) => unknown)[] = [];
const page = {
  on: vi.fn(),
  route: (_: unknown, handler: (route: Route) => unknown) => Promise.resolve(void routes.unshift(handler)),
  waitForResponse: () => Promise.resolve(undefined),
  evaluate: () => Promise.resolve(false),
} as unknown as Page;

/** What the page's stubs answer `name` with, or 'passed on' when none does. */
async function ask(name: string): Promise<string> {
  let answer = 'passed on';
  for (const handler of routes) {
    let passed = false;
    await handler({
      request: () => ({
        url: () => 'http://app.test/api/graphql',
        method: () => 'POST',
        postDataJSON: () => ({ operationName: name, variables: {} }),
      }),
      fallback: () => Promise.resolve(void (passed = true)),
      fulfill: ({ body }: { body: string }) => Promise.resolve(void (answer = body)),
    } as unknown as Route);
    if (!passed) break;
  }
  return answer;
}

describe("the generated shots' owner stubs", () => {
  beforeAll(() => visitor(page));

  it('answer nothing on a page that has only been a visitor’s', async () => {
    expect(await ask('TurnDownRulebook')).toBe('passed on');
    expect(await ask('Session')).toBe('passed on');
  });

  it('answer each of her operations, also after the next visitor’s load', async () => {
    await becomeOwner(page);
    await visitor(page);
    for (const name of operations.filter((n) => !NOT_HERS.includes(n) && n !== 'Session'))
      expect(await ask(name), name).not.toBe('passed on');
  });

  it('pass on what the e2e fixtures answer', async () => {
    await becomeOwner(page);
    for (const name of ['BoxArtCovers', 'KingdomPictures', 'RulePictures', 'ToolIdeas', 'Games', 'ApprovedCards'])
      expect(await ask(name), name).toBe('passed on');
  });

  it('leave the session to the visitor’s stub once the page is a visitor’s again', async () => {
    await visitor(page);
    expect(await ask('Session')).toBe('passed on');
    await becomeOwner(page);
    expect(await ask('Session')).toContain('"admin":true');
  });
});
