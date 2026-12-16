// LOCAL REVIEW ONLY (never on the PR branch; dev server only, a deployed preview signs in for real): on the dev server, the owner's
// session and the cards operations are answered here with sample cards kept in
// memory, since a localhost page can't sign in as the owner. Generate cycles the
// calculator through every type so each preview can be looked at.

type Part = 'setup' | 'scoring' | 'calculator';

const source = (page: number, quote: string) => ({ book: 1, page, quote });

/** Setup steps for two to four players, one for three only, and a first-player line. */
export const SETUP = {
  counts: [2, 3, 4],
  levels: false,
  lines: [
    {
      id: 's1',
      text: ['Put the board in the middle of the table'],
      counts: null,
      level: null,
      starts: false,
      ...source(2, 'Put the board in the middle of the table.'),
    },
    {
      id: 's2',
      text: ['Each player takes ', { n: '35' }, ' armies'],
      counts: [3],
      level: null,
      starts: false,
      ...source(2, 'Each player takes 35 armies.'),
    },
    {
      id: 's3',
      text: ['The youngest player goes first'],
      counts: null,
      level: null,
      starts: true,
      ...source(3, 'The youngest player goes first.'),
    },
  ],
};

export const SCORING = {
  rules: [
    {
      id: 'r1',
      text: 'Hold a continent: **3** points a turn',
      end: false,
      ...source(5, 'Hold a continent for three points a turn.'),
    },
    {
      id: 'r2',
      text: 'The game ends when a player holds every territory',
      end: true,
      ...source(6, 'The game ends when a player holds every territory.'),
    },
  ],
};

export const SCOREBOARD = {
  type: 'scoreboard',
  target: 50,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: source(6, 'The first player to 50 points wins.'),
};

export const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'c1', label: 'Eggs', rate: null, ...source(8, 'Score one point for each egg.') },
    {
      id: 'c2',
      label: 'Unused food',
      rate: { count: 2, points: 1 },
      ...source(8, 'One point for every two unused food.'),
    },
  ],
};

export const TEAMS = { type: 'teams', target: 30, turnSeconds: 45, source: source(4, 'The first team to 30 wins.') };

export const NONE = {
  type: 'none',
  why: 'A co-operative game: the table wins or loses together.',
  source: source(7, 'Players win or lose together.'),
};

export const CUSTOM = {
  type: 'needs-custom',
  reason: 'Scores depend on a map no generic calculator draws.',
  source: source(9, 'Count the regions on the map.'),
};

/** What the owner's GameCards query answers for one part. */
export const owned = (kind: Part, body: unknown, status: 'draft' | 'approved') => ({
  kind,
  status,
  body: JSON.stringify(body),
  updatedAt: 1_700_000_000_000,
});

/** The three parts as the sheet reads them, each a draft or each approved. */
export const threeParts = (calculator: unknown, status: 'draft' | 'approved') => [
  owned('setup', SETUP, status),
  owned('scoring', SCORING, status),
  owned('calculator', calculator, status),
];

type Kind = 'setup' | 'scoring' | 'calculator';
type Row = ReturnType<typeof owned>;
const CALCULATORS = [SHEET, SCOREBOARD, TEAMS, NONE, CUSTOM];
const store = new Map<string, Row[]>();
let next = 0;

const initial = (): Row[] => [
  owned('setup', SETUP, 'draft'),
  owned('scoring', SCORING, 'draft'),
  owned('calculator', CALCULATORS[0], 'draft'),
];
const rows = (id: string): Row[] => {
  if (!store.has(id)) store.set(id, initial());
  return store.get(id)!;
};
const put = (id: string, row: Row) => store.set(id, [...rows(id).filter((r) => r.kind !== row.kind), row]);

export function localOwnerAnswer(document: { toString(): string }, variables: unknown): unknown {
  if (import.meta.env.MODE !== 'development' || !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname))
    return undefined;
  const name = /(?:query|mutation)\s+(\w+)/.exec(document.toString())?.[1];
  const v = (variables ?? {}) as { id: string; kind: Kind; body: string; approve: boolean; kinds: Kind[] | null };
  switch (name) {
    case 'Session':
      return { session: { admin: true } };
    case 'GameCards':
      return { gameCards: rows(v.id) };
    case 'SaveGameCard': {
      const row = { ...owned(v.kind, JSON.parse(v.body), v.approve ? 'approved' : 'draft') };
      put(v.id, row);
      return { saveGameCard: row };
    }
    case 'DiscardGameCard':
      store.set(
        v.id,
        rows(v.id).filter((r) => r.kind !== v.kind),
      );
      return { discardGameCard: true };
    case 'GenerateGameCards': {
      next += 1;
      const calc = CALCULATORS[next % CALCULATORS.length];
      for (const r of rows(v.id)) if (r.status === 'draft') put(v.id, r);
      if (!rows(v.id).some((r) => r.kind === 'setup')) put(v.id, owned('setup', SETUP, 'draft'));
      if (!rows(v.id).some((r) => r.kind === 'scoring')) put(v.id, owned('scoring', SCORING, 'draft'));
      if (rows(v.id).find((r) => r.kind === 'calculator')?.status !== 'approved')
        put(v.id, owned('calculator', calc, 'draft'));
      return { generateGameCards: { cards: rows(v.id), kept: [], notStored: [], unsourced: [] } };
    }
    default:
      return undefined;
  }
}
