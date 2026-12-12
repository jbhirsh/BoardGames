// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { filterToSearchParams, searchParamsToFilter, buildShareUrl } from '../utils/filterUrl';
import { initialFilterState } from '../data/initialFilterState';
import type { FilterState } from '../data/types';

function makeState(overrides: Partial<FilterState> = {}): FilterState {
  return {
    ...initialFilterState,
    keywords: new Set(initialFilterState.keywords),
    ...overrides,
  };
}

describe('filterToSearchParams', () => {
  it('produces empty params for initial state', () => {
    expect(filterToSearchParams(initialFilterState).toString()).toBe('');
  });

  it('encodes duration, players, and keyword mode', () => {
    const state = makeState({
      duration: 15,
      players: 5,
      keywordMode: 'and',
      keywords: new Set(['strategy', 'family']),
    });
    const params = filterToSearchParams(state);
    expect(params.get('d')).toBe('15');
    expect(params.get('p')).toBe('5');
    expect(params.get('m')).toBe('and');
    expect(params.get('k')).toBe('family,strategy');
  });

  it('encodes search, sort, and view', () => {
    const state = makeState({
      search: 'catan',
      sort: 'group',
      baseSort: 'group',
      view: 'grid',
    });
    const params = filterToSearchParams(state);
    expect(params.get('q')).toBe('catan');
    expect(params.get('s')).toBe('group');
    expect(params.get('v')).toBe('grid');
  });

  it('encodes the wishlist mode and omits the default', () => {
    expect(filterToSearchParams(makeState({ collection: 'want' })).get('c')).toBe('want');
    expect(filterToSearchParams(makeState({ collection: 'own' })).has('c')).toBe(false);
  });

  it('parses the wishlist mode and ignores unknown values', () => {
    expect(searchParamsToFilter(new URLSearchParams('c=want')).collection).toBe('want');
    expect(searchParamsToFilter(new URLSearchParams('c=everything')).collection).toBe('own');
  });

  it('omits active column sort, serialising baseSort instead', () => {
    // sort='name-asc' is a transient column-sort; baseSort is still the
    // default 'az', so the URL should have no `s` at all.
    const params = filterToSearchParams(makeState({ sort: 'name-asc', baseSort: 'az' }));
    expect(params.has('s')).toBe(false);
  });

  it('serialises baseSort and ignores sort when they diverge', () => {
    const params = filterToSearchParams(makeState({ sort: 'name-asc', baseSort: 'group' }));
    expect(params.get('s')).toBe('group');
  });

  it('omits defaults', () => {
    const params = filterToSearchParams(makeState({ keywordMode: 'or', view: 'list', baseSort: 'az' }));
    expect(params.has('m')).toBe(false);
    expect(params.has('v')).toBe(false);
    expect(params.has('s')).toBe(false);
  });
});

describe('searchParamsToFilter', () => {
  it('returns initial state for empty params', () => {
    const state = searchParamsToFilter(new URLSearchParams(''));
    expect(state.duration).toBe('all');
    expect(state.players).toBe(0);
    expect(state.keywords.size).toBe(0);
    expect(state.search).toBe('');
    expect(state.baseSort).toBe('az');
    expect(state.view).toBe('list');
  });

  it('parses valid params', () => {
    const state = searchParamsToFilter(new URLSearchParams('d=30&p=4&k=strategy,family&m=and&q=epic&s=group&v=grid'));
    expect(state.duration).toBe(30);
    expect(state.players).toBe(4);
    expect(state.keywords.has('strategy')).toBe(true);
    expect(state.keywords.has('family')).toBe(true);
    expect(state.keywordMode).toBe('and');
    expect(state.search).toBe('epic');
    expect(state.sort).toBe('group');
    expect(state.baseSort).toBe('group');
    expect(state.view).toBe('grid');
  });

  it('ignores column-sort values that are never emitted', () => {
    // name-asc / dur-desc etc. are valid SortMode values but internal to
    // list-view column sorting and intentionally never serialised. They
    // must not be accepted on the way back in.
    for (const s of ['name-asc', 'name-desc', 'dur-asc', 'dur-desc', 'players-asc', 'players-desc']) {
      const state = searchParamsToFilter(new URLSearchParams(`s=${s}`));
      expect(state.baseSort).toBe('az');
      expect(state.sort).toBe('az');
    }
  });

  it('opens a link from before time budgets at the budget that keeps its games', () => {
    expect(searchParamsToFilter(new URLSearchParams('d=quick')).duration).toBe(15);
    expect(searchParamsToFilter(new URLSearchParams('d=medium')).duration).toBe(60);
    // "Long" (60+ min) had no upper end to keep.
    expect(searchParamsToFilter(new URLSearchParams('d=long')).duration).toBe('all');
  });

  it('reads the vote sort for the wishlist only', () => {
    const want = searchParamsToFilter(new URLSearchParams('c=want&s=votes'));
    expect(want.sort).toBe('votes');
    expect(want.baseSort).toBe('votes');
    expect(filterToSearchParams(want).get('s')).toBe('votes');
    const own = searchParamsToFilter(new URLSearchParams('s=votes'));
    expect(own.sort).toBe(initialFilterState.sort);
    expect(own.baseSort).toBe(initialFilterState.sort);
  });

  it('takes only the budgets the filter offers', () => {
    for (const d of ['45', '0', '-15', '15abc', 'toString', '']) {
      expect(searchParamsToFilter(new URLSearchParams(`d=${d}`)).duration).toBe('all');
    }
    expect(searchParamsToFilter(new URLSearchParams('d=60')).duration).toBe(60);
  });

  it('ignores invalid duration, keywords, sort, view, and mode', () => {
    const state = searchParamsToFilter(
      new URLSearchParams('d=forever&k=notakw,strategy,bogus&m=xor&s=chaotic&v=cards'),
    );
    expect(state.duration).toBe('all');
    expect(state.keywords.has('strategy')).toBe(true);
    expect(state.keywords.size).toBe(1);
    expect(state.keywordMode).toBe('or');
    expect(state.baseSort).toBe('az');
    expect(state.view).toBe('list');
  });

  it('ignores non-numeric or out-of-range player counts', () => {
    expect(searchParamsToFilter(new URLSearchParams('p=abc')).players).toBe(0);
    expect(searchParamsToFilter(new URLSearchParams('p=0')).players).toBe(0);
    expect(searchParamsToFilter(new URLSearchParams('p=1')).players).toBe(1);
    expect(searchParamsToFilter(new URLSearchParams('p=999')).players).toBe(0);
    expect(searchParamsToFilter(new URLSearchParams('p=-3')).players).toBe(0);
    // Partial numeric strings: parseInt('5abc', 10) === 5 would silently
    // accept this; Number('5abc') is NaN.
    expect(searchParamsToFilter(new URLSearchParams('p=5abc')).players).toBe(0);
    // Floats must be rejected too.
    expect(searchParamsToFilter(new URLSearchParams('p=5.5')).players).toBe(0);
  });
});

describe('roundtrip', () => {
  it('preserves a representative filter state', () => {
    const original = makeState({
      duration: 60,
      players: 5,
      keywords: new Set(['strategy', 'team']),
      keywordMode: 'and',
      search: 'quick party',
      sort: 'group',
      baseSort: 'group',
      view: 'grid',
      collection: 'want',
    });
    const params = filterToSearchParams(original);
    const restored = searchParamsToFilter(params);
    expect(restored.collection).toBe('want');
    expect(restored.duration).toBe(original.duration);
    expect(restored.players).toBe(original.players);
    expect([...restored.keywords].sort()).toEqual([...original.keywords].sort());
    expect(restored.keywordMode).toBe(original.keywordMode);
    expect(restored.search).toBe(original.search);
    expect(restored.baseSort).toBe(original.baseSort);
    expect(restored.view).toBe(original.view);
  });
});

describe('buildShareUrl', () => {
  const origin = 'https://games.example';

  it('returns origin + "/" when no filters are set', () => {
    expect(buildShareUrl(initialFilterState, origin)).toBe(`${origin}/`);
  });

  it('appends a query string when filters are set', () => {
    const url = buildShareUrl(makeState({ duration: 15, players: 4 }), origin);
    expect(url.startsWith(`${origin}/?`)).toBe(true);
    expect(url).toContain('d=15');
    expect(url).toContain('p=4');
  });
});

describe('every link reads and writes as it always has', () => {
  // Each parameter's spellings, from the canonical one to old and unknown
  // ones, with what the canonical URL carries for it ('' for nothing). The
  // product of all of them, old links included, must read to a state that
  // writes back exactly this, and the state must survive that round trip.
  const D: [string | null, string][] = [
    [null, ''],
    ['15', '15'],
    ['30', '30'],
    ['60', '60'],
    ['quick', '15'],
    ['medium', '60'],
    ['long', ''],
    ['45', ''],
  ];
  const P: [string | null, string][] = [
    [null, ''],
    ['1', '1'],
    ['4', '4'],
    ['0', ''],
    ['100', ''],
  ];
  const K: [string | null, string][] = [
    [null, ''],
    ['strategy', 'strategy'],
    ['strategy,family', 'family,strategy'],
    ['bogus,word', 'word'],
  ];
  const M: [string | null, string][] = [
    [null, ''],
    ['and', 'and'],
    ['or', ''],
    ['xor', ''],
  ];
  const Q: [string | null, string][] = [
    [null, ''],
    ['cat', 'cat'],
  ];
  // Votes is the wishlist's alone: on the collection it reads as the default.
  const S: [string | null, (want: boolean) => string][] = [
    [null, () => ''],
    ['az', () => ''],
    ['group', () => 'group'],
    ['quick', () => 'quick'],
    ['long', () => 'long'],
    ['votes', (want) => (want ? 'votes' : '')],
    ['name-asc', () => ''],
    ['dur-desc', () => ''],
    ['weight-asc', () => ''],
    ['chaos', () => ''],
  ];
  const V: [string | null, string][] = [
    [null, ''],
    ['grid', 'grid'],
    ['list', ''],
  ];
  const C: [string | null, string][] = [
    [null, ''],
    ['want', 'want'],
    ['own', ''],
    ['all', ''],
  ];

  it('covers every combination', () => {
    const mismatches: string[] = [];
    let checked = 0;
    for (const [d, dOut] of D)
      for (const [p, pOut] of P)
        for (const [k, kOut] of K)
          for (const [m, mOut] of M)
            for (const [q, qOut] of Q)
              for (const [s, sOut] of S)
                for (const [v, vOut] of V)
                  for (const [c, cOut] of C) {
                    const input = new URLSearchParams();
                    for (const [key, val] of [
                      ['d', d],
                      ['p', p],
                      ['k', k],
                      ['m', m],
                      ['q', q],
                      ['s', s],
                      ['v', v],
                      ['c', c],
                    ] as const) {
                      if (val !== null) input.set(key, val);
                    }
                    const expected = new URLSearchParams();
                    const out: [string, string][] = [
                      ['d', dOut],
                      ['p', pOut],
                      ['k', kOut],
                      ['m', mOut],
                      ['q', qOut],
                      ['s', sOut(cOut === 'want')],
                      ['v', vOut],
                      ['c', cOut],
                    ];
                    for (const [key, val] of out) if (val) expected.set(key, val);

                    const state = searchParamsToFilter(input);
                    const written = filterToSearchParams(state).toString();
                    const reread = searchParamsToFilter(new URLSearchParams(written));
                    if (written !== expected.toString()) mismatches.push(`${input} wrote ${written}, not ${expected}`);
                    else if (
                      JSON.stringify({ ...reread, keywords: [...reread.keywords].sort() }) !==
                      JSON.stringify({ ...state, keywords: [...state.keywords].sort() })
                    ) {
                      mismatches.push(`${input} did not survive the round trip`);
                    }
                    checked++;
                  }
    expect(mismatches).toEqual([]);
    expect(checked).toBe(D.length * P.length * K.length * M.length * Q.length * S.length * V.length * C.length);
  });

  it('reads a base sort as both the sort and the order a column sort returns to', () => {
    for (const s of ['az', 'group', 'quick', 'long', 'votes'] as const) {
      const state = searchParamsToFilter(new URLSearchParams(`s=${s}&c=want`));
      expect([state.sort, state.baseSort]).toEqual([s, s]);
    }
  });
});
