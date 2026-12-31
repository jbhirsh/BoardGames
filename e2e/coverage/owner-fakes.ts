// The owner's side of the generated shots (ci#434): her session and sample data, on the open page.
import type { Page, Request } from '@playwright/test';
import { allParts, CUSTOM, SHEET } from '../cards';
import { operationOf } from '../fixtures';
import { LOST_CITIES_DRAFT, LOST_CITIES_REVIEW } from '../games';

const DAY = '2026-12-21';
const P = (name: string, score: number, won = false) => ({ name, score, won });
const PLAYS = [
  { id: '00000000-0000-4000-8000-000000000001', gameId: '7-wonders', part: '', playedOn: DAY, createdAt: 2, houseRules: [], players: [P('Maya', 99, true), P('Jess', 97)] },
  { id: '00000000-0000-4000-8000-000000000002', gameId: 'azul', part: '', playedOn: DAY, createdAt: 1, houseRules: [], players: [P('Jess', 78, true), P('Sam', 64)] },
  // An expansion's play and a campaign attempt, so no field the app asks for is empty in every answer.
  { id: '00000000-0000-4000-8000-000000000003', gameId: 'one-night-werewolf', part: 'daybreak', playedOn: DAY, createdAt: 0, houseRules: [], players: [P('Jess', 3, true), P('Sam', 1)] },
  { id: '00000000-0000-4000-8000-000000000004', gameId: 'hogwarts-battle', part: '', chapter: 'game-1', playedOn: DAY, createdAt: -1, houseRules: ['Stack duplicates'], players: [P('Jess', 0, true), P('Sam', 0, true)] },
];

/** A fill-in whose search found a rulebook, waiting for her approval. */
const FOUND = {
  available: true,
  state: 'SUCCEEDED',
  url: 'https://github.com/jbhirsh/BoardGames/actions/runs/101',
  jobs: [
    { name: 'find', state: 'SUCCEEDED', summary: "Found: www.example-publisher.test, the publisher's own site" },
    { name: 'preview', state: 'SUCCEEDED', summary: 'Ready to review: www.example-publisher.test' },
  ],
};
const NO_RUN = { available: true, state: 'NONE', url: null, jobs: [] };

const POLL = {
  id: '0123456789abcdef',
  title: 'Game night',
  games: ['azul', 'catan'],
  addedGames: [],
  closesAt: Date.UTC(2030, 0, 8, 12),
  ballots: [],
  mine: null,
};

/**
 * Her pages the crawl opens though no visitor link leads to their state: one game for each of
 * her states.
 */
export const HER_PAGES = [
  '/rules/azul',
  '/rules/7-wonders',
  '/rules/catan',
  '/plays',
  '/stats',
  '/shelf',
  '/rules/hogwarts-battle',
];

/** Whether each page is the owner's now. The stubs stay on the page; a visitor's load turns this off. */
const owners = new WeakMap<Page, boolean>();
/** The pages that have been hers. */
const been = new WeakSet<Page>();
/**
 * Every page asks `Session`, so it alone follows `owners`. The rest stay on, as a click of hers can
 * reach them late. Visitors ask `Poll` too, but none opens a poll here.
 */
const SHARED = 'Session';
/**
 * Her other operations, each refused so that a click never strays. `ToolIdeas` and `BoxArtCovers` are
 * left out, as the e2e fixtures answer them.
 */
const REFUSED = [
  'AddGame',
  'DecideSuggestion',
  'DeletePlay',
  'DiscardGameCard',
  'DiscardWriteUp',
  'DismissToolIdea',
  'DraftWriteUp',
  'EditGame',
  'EditPlay',
  'FindAwards',
  'GenerateGameCards',
  'LogPlay',
  'MoveGame',
  'PreviewBggId',
  'RemoveGame',
  'SaveGameCard',
];
const pending = new WeakMap<Page, { open: Set<Request>; idle: (() => void)[] }>();

function track(page: Page) {
  const state = { open: new Set<Request>(), idle: [] as (() => void)[] };
  const wake = () => {
    if (state.open.size === 0) for (const resolve of state.idle.splice(0)) resolve();
  };
  page.on('request', (r) => {
    // A new document drops the old one's requests, which may never report back.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) state.open.clear();
    state.open.add(r);
  });
  const done = (r: Request) => {
    state.open.delete(r);
    wake();
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  pending.set(page, state);
}

/** Resolves once no request is in flight. */
export async function quiet(page: Page): Promise<void> {
  const state = pending.get(page)!;
  if (state.open.size > 0) await new Promise<void>((resolve) => state.idle.push(resolve));
}

async function stubs(page: Page): Promise<void> {
  const reply = async (name: string, body: (v: Record<string, unknown>) => unknown) => {
    await page.route(
      (url) => url.pathname === '/api/graphql',
      (route) => {
        const op = operationOf(route.request());
        const isHers = name === SHARED ? owners.get(page) : been.has(page);
        if (op?.operationName !== name || !isHers) return route.fallback();
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body(op.variables)) });
      },
    );
  };
  const hers = (name: string, answer: (v: Record<string, unknown>) => unknown) => reply(name, (v) => ({ data: answer(v) }));
  for (const name of REFUSED) await reply(name, () => ({ errors: [{ message: 'The generated shots make no such change' }] }));
  await hers('Session', () => ({ session: { admin: true } }));
  await hers('PendingSuggestions', () => ({
    pendingSuggestions: [{ id: '1', game: 'Heat', name: 'Sam', note: 'We played it at the lake.' }],
  }));
  await hers('Plays', () => ({ plays: PLAYS }));
  await hers('CampaignStart', () => ({ campaignStart: null }));
  await hers('StartCampaign', () => ({ startCampaign: 0 }));
  await hers('LastPlays', () => ({ plays: PLAYS.map(({ id, gameId, part, playedOn }) => ({ id, gameId, part, playedOn })) }));
  await hers('GameCards', ({ gameId, id }) => {
    const game = String(gameId ?? id);
    if (game === 'azul') return { gameCards: allParts(SHEET, 'draft') };
    if (game === '7-wonders') return { gameCards: allParts(SHEET, 'approved') };
    if (game === 'catan') return { gameCards: allParts(CUSTOM, 'approved') };
    return { gameCards: [] };
  });
  // Azul has a write-up draft waiting, and 7 Wonders a rulebook found for it.
  await hers('WriteUpDraft', ({ id }) => ({ writeUpDraft: id === 'azul' ? { sections: LOST_CITIES_DRAFT } : null }));
  await hers('FillInRun', ({ id }) => ({ fillInRun: id === '7-wonders' ? FOUND : NO_RUN }));
  await hers('RulebookReview', () => ({ rulebookReview: LOST_CITIES_REVIEW }));
  // What her buttons and sheets ask that no visitor does. Nothing is stored.
  await hers('PreviewGame', () => ({ previewGame: { outcome: 'NO_MATCH', details: null, matches: [] } }));
  await hers('PublishWriteUp', () => ({ publishWriteUp: LOST_CITIES_DRAFT.map(({ heading, body }) => ({ heading, body })) }));
  await hers('StartFillIn', () => ({ startFillIn: NO_RUN }));
  // The crawl presses Approve on 7 Wonders' found rulebook too.
  await hers('ApproveRulebook', () => ({ approveRulebook: NO_RUN }));
  await hers('TurnDownRulebook', () => ({ turnDownRulebook: NO_RUN }));
  // The poll she starts opens its page.
  await hers('CreatePoll', () => ({ createPoll: { id: POLL.id } }));
  await hers('Poll', () => ({ poll: POLL }));
}

/** Before a visitor's load. */
export async function visitor(page: Page): Promise<void> {
  if (!pending.has(page)) {
    track(page);
    await stubs(page);
  }
  owners.set(page, false);
}

/** Turns the open page into the owner's, without a reload. */
export async function becomeOwner(page: Page): Promise<void> {
  owners.set(page, true);
  been.add(page);
  const asked = page
    .waitForResponse((r) => operationOf(r.request())?.operationName === 'Session')
    // A page with nothing of hers never asks: the wait then ends with the page.
    .catch(() => undefined);
  const heard = await page.evaluate(() => {
    localStorage.setItem('gameroom:owner', '1');
    return !window.dispatchEvent(new Event('gameroom:session-changed', { cancelable: true }));
  });
  if (heard) await asked;
}
