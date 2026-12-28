// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { SOURCES_MAX, upgradeSources as server } from '../../api/_lib/cardSources';
import { storedCard } from '../../api/_lib/storedCard';
import { readCard } from '../data/gameCards';

// An older card's single source (#594) reads as a one-item list, server and page.

const SRC = { book: 1, page: 3, quote: 'Deal five tiles.' };

describe('upgradeSources', () => {
  it('turns a line’s book, page and quote into a list of one', () => {
    expect(server({ id: 'a', ...SRC })).toEqual({ id: 'a', sources: [SRC] });
  });

  it('turns a line the owner wrote (all null) into an empty list', () => {
    expect(server({ id: 'a', book: null, page: null, quote: null })).toEqual({ id: 'a', sources: [] });
  });

  it('turns a calculator’s source, or none, into a list', () => {
    expect(server({ source: SRC })).toEqual({ sources: [SRC] });
    expect(server({ source: null })).toEqual({ sources: [] });
  });

  it('goes all the way down, through lists, and leaves a new card as it is', () => {
    const old = { kinds: [{ id: 'k', ...SRC }], rules: [{ id: 'r', book: null, page: null, quote: null }] };
    expect(server(old)).toEqual({ kinds: [{ id: 'k', sources: [SRC] }], rules: [{ id: 'r', sources: [] }] });
    const fresh = { lines: [{ id: 'a', sources: [SRC, { ...SRC, page: 4 }] }] };
    expect(server(fresh)).toEqual(fresh);
  });

  it('drops a stray part of a source rather than reading it as a quote', () => {
    expect(server({ id: 'a', page: 3 })).toEqual({ id: 'a' });
  });

  it('reads a source only when book, page and quote are all there', () => {
    expect(server({ id: 'a', book: 1, page: 3 })).toEqual({ id: 'a' });
    expect(server({ id: 'a', book: 1, quote: 'x' })).toEqual({ id: 'a' });
    expect(server({ id: 'a', page: 3, quote: 'x' })).toEqual({ id: 'a' });
    expect(server({ id: 'a', quote: 'x' })).toEqual({ id: 'a' });
    expect(server({ id: 'a', book: 1 })).toEqual({ id: 'a' });
  });

  it('passes what is not an object through', () => {
    expect(server(null)).toBeNull();
    expect(server('x')).toBe('x');
    expect(server([1, 'a'])).toEqual([1, 'a']);
  });

  it('holds the same cap of ten on both sides', () => {
    const rules = (n: number) => ({
      rules: [{ id: 'a', text: 'x', counts: null, outcome: null, sources: Array.from({ length: n }, () => SRC) }],
    });
    expect(SOURCES_MAX).toBe(10);
    expect(readCard('scoring', JSON.stringify(rules(10)))).not.toBeNull();
    expect(readCard('scoring', JSON.stringify(rules(11)))).toBeNull();
  });

  it('keeps endPage only for the page after, and the api and the page agree on any sources', async () => {
    const source = fc.record(
      {
        book: fc.integer({ min: -1, max: 3 }),
        page: fc.oneof(fc.integer({ min: -1, max: 12 }), fc.constant('3')),
        endPage: fc.oneof(fc.integer({ min: -1, max: 13 }), fc.constant(null), fc.constant('4')),
        quote: fc.constantFrom('Deal five.', 'Draw a card.'),
      },
      { requiredKeys: ['book', 'page', 'quote'] },
    );
    await fc.assert(
      fc.property(fc.array(source, { maxLength: 7 }), (sources) => {
        const body = { rules: [{ id: 'a', text: 'x', counts: null, outcome: null, sources }] };
        const inPage = readCard('scoring', JSON.stringify(body));
        const onServer = storedCard('scoring', body);
        expect(inPage !== null).toBe('card' in onServer);
        if (inPage === null) return;
        for (const s of sources) expect(s.endPage === undefined || s.endPage === (s.page as number) + 1).toBe(true);
        // What the server keeps reads back the same, `endPage` and all.
        expect(readCard('scoring', JSON.stringify((onServer as { card: object }).card))).toEqual(inPage);
      }),
    );
  });

  it('reads the same in the page as on the server, for any older or newer card', async () => {
    const source = fc.record({
      book: fc.integer({ min: 1, max: 3 }),
      page: fc.integer({ min: 1, max: 99 }),
      quote: fc.string({ minLength: 1, maxLength: 20 }),
    });
    const line = fc.oneof(
      fc.record({
        id: fc.constant('a'),
        text: fc.constant('x'),
        counts: fc.constant(null),
        outcome: fc.constant(null),
        sources: fc.array(source, { maxLength: 10 }),
      }),
      source.map((s) => ({ id: 'a', text: 'x', counts: null, outcome: null, ...s })),
      fc.constant({ id: 'a', text: 'x', counts: null, outcome: null, book: null, page: null, quote: null }),
    );
    await fc.assert(
      fc.property(fc.array(line, { maxLength: 4 }), (rules) => {
        const body = JSON.stringify({ rules });
        const viaPage = readCard('scoring', body);
        const viaServer = server({ rules });
        expect(viaPage).toEqual(viaServer);
      }),
    );
  });
});
