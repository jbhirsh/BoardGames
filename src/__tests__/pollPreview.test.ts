// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { pollImages, polls } from '../../api/_db/schema';
import { cleanFilters, jpegBytes } from '../../api/_lib/polls';
import { IMAGE_PATH, PREVIEW_PATH, pollPage, pollPicture } from '../../api/_resolvers/pollPreview';
import { OWNER_COOKIE, testApi, type TestApi } from './helpers/api';
import { curated, seed } from './helpers/rows';

// A poll's locked filters and its link preview (#291): what createPoll stores, and what a preview fetcher reads.

const POLL = '0123456789abcdef';
const BASE = 'https://games.test';
const OWNER = { cookie: OWNER_COOKIE };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const NONE = { players: 0, maxMins: 0, exactMins: 0, keywords: [] as string[], search: '' };

const CREATE = `mutation ($filters: PollFiltersInput, $image: String) {
  createPoll(title: "Six of us <b>", games: ["azul"], filters: $filters, image: $image) {
    filters { players maxMins exactMins keywords search }
  }
}`;

const apis: TestApi[] = [];
async function api(): Promise<TestApi> {
  const made = testApi();
  apis.push(made);
  await seed(await made.db(), { gameRows: [curated({ id: 'azul', name: 'Azul', status: 'owned' })] });
  return made;
}
afterEach(async () => {
  await Promise.all(apis.splice(0).map((a) => a.close()));
});

describe('the filters a poll is made from', () => {
  it('are kept as given and answered back', async () => {
    const a = await api();
    const filters = { ...NONE, players: 6, maxMins: 30, keywords: ['party'] };
    const res = await a.run(CREATE, { filters }, OWNER);
    expect(res.data).toEqual({ createPoll: { filters } });
  });

  it('are none when nothing narrowed', async () => {
    const a = await api();
    expect((await a.run(CREATE, { filters: NONE }, OWNER)).data).toEqual({ createPoll: { filters: null } });
  });

  it.each([{ players: -1 }, { maxMins: 1000 }, { keywords: ['nonsense'] }])(
    'are refused out of range: %o',
    async (over) => {
      const a = await api();
      const res = await a.run(CREATE, { filters: { ...NONE, ...over } }, OWNER);
      expect(res.errors[0]?.extensions?.code).toBe('BAD_REQUEST');
      expect(await (await a.db()).select().from(polls)).toEqual([]);
    },
  );

  it('drop control characters from the search and cut it short', () => {
    expect(cleanFilters({ ...NONE, search: ` a\u0007${'b'.repeat(100)} ` })?.search).toBe(`a${'b'.repeat(79)}`);
    expect(cleanFilters(null)).toBeNull();
    expect(cleanFilters({ ...NONE, exactMins: 1.5 })).toBeUndefined();
  });
});

describe('the preview picture', () => {
  it('is stored with the poll and served as a JPEG that may be cached', async () => {
    const a = await api();
    await a.run(CREATE, { image: JPEG }, OWNER);
    const answer = await pollPicture(a.deps.polls, POLL);
    expect(answer.status).toBe(200);
    expect(answer.headers['Content-Type']).toBe('image/jpeg');
    expect(answer.headers['Cache-Control']).toContain('public');
    expect(Buffer.from(answer.body as Uint8Array).toString('base64')).toBe(JPEG);
  });

  it('is a 404 where the poll has none', async () => {
    const a = await api();
    await a.run(CREATE, {}, OWNER);
    expect((await pollPicture(a.deps.polls, POLL)).status).toBe(404);
    expect(await (await a.db()).select().from(pollImages)).toEqual([]);
  });

  it('must be a JPEG of a modest size, or the poll is not made', async () => {
    const a = await api();
    const res = await a.run(CREATE, { image: Buffer.from('<svg/>').toString('base64') }, OWNER);
    expect(res.errors[0]?.message).toBe('invalid picture');
    expect(await (await a.db()).select().from(polls)).toEqual([]);
    expect(jpegBytes('not base64!')).toBeNull();
    const big = Buffer.alloc(300_001);
    big.set([0xff, 0xd8, 0xff]);
    expect(jpegBytes(big.toString('base64'))).toBeNull();
    expect(jpegBytes('A'.repeat(600_001))).toBeNull();
  });
});

describe("a preview fetcher's page", () => {
  it('names the poll, escaped, and points at its picture, needing no sign-in and never cached', async () => {
    const a = await api();
    await a.run(CREATE, { image: JPEG }, OWNER);
    const answer = await pollPage(a.deps.polls, POLL, BASE);
    expect(answer.headers).toMatchObject({ 'Cache-Control': 'no-store', Vary: 'User-Agent' });
    expect(answer.body).toContain('<meta property="og:title" content="Six of us &#60;b&#62;">');
    expect(answer.body).toContain(`content="${BASE}/api/poll-image/${POLL}.jpg"`);
    expect(answer.body).not.toContain('<b>');
  });

  it("falls back to the site's picture without one of its own", async () => {
    const a = await api();
    await a.run(CREATE, {}, OWNER);
    expect((await pollPage(a.deps.polls, POLL, BASE)).body).toContain(`content="${BASE}/og-image.png"`);
  });

  it('says no more than poll.html does for a closed or unknown poll', async () => {
    const a = await api();
    await a.run(CREATE, { image: JPEG }, OWNER);
    await (await a.db()).update(polls).set({ closesAt: 1 }).where(eq(polls.id, POLL));
    const { body } = await pollPage(a.deps.polls, POLL, BASE);
    expect(body).toContain('content="Game Room Poll"');
    expect(body).toContain(`content="${BASE}/og-image.png"`);
  });
});

describe('the preview paths', () => {
  it('are a poll link and its picture, and nothing else', () => {
    expect(PREVIEW_PATH.exec(`/poll/${POLL}`)?.[1]).toBe(POLL);
    expect(PREVIEW_PATH.exec(`/poll/${POLL}?x=1`)?.[1]).toBe(POLL);
    expect(IMAGE_PATH.exec(`/api/poll-image/${POLL}.jpg`)?.[1]).toBe(POLL);
    for (const path of ['/api/graphql', '/poll/nope', '/api/poll-image/x.jpg']) {
      expect(PREVIEW_PATH.test(path) || IMAGE_PATH.test(path)).toBe(false);
    }
  });
});
