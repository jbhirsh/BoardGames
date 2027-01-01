// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { onePerPage, passagesAt } from '../utils/pageCites';

describe('onePerPage', () => {
  it('gives each page one chip, in the order first cited, with every passage', () => {
    const cites = [
      { page: 5, quote: 'One.' },
      { page: 7, quote: 'Two.' },
      { page: 5, quote: 'Three.' },
      { page: 5, quote: 'Four.' },
    ];
    expect(onePerPage(cites)).toEqual([
      { page: 5, quote: 'One.', more: [{ quote: 'Three.' }, { quote: 'Four.' }] },
      { page: 7, quote: 'Two.' },
    ]);
  });

  it('keeps the same page of two rulebooks apart', () => {
    const cites = [{ page: 5 }, { page: 5, part: 'europe' }, { page: 5, part: 'europe', quote: 'Q.' }];
    expect(onePerPage(cites)).toEqual([{ page: 5 }, { page: 5, part: 'europe', quote: 'Q.' }]);
    expect(
      onePerPage([
        { page: 5, part: 'europe' },
        { page: 5, part: 'asia' },
      ]),
    ).toHaveLength(2);
  });

  it('names both pages where one passage is cut by a page break, and puts that one first', () => {
    const cites = [
      { page: 5, quote: 'Short.' },
      { page: 5, endPage: 6, quote: 'Cut.' },
    ];
    expect(onePerPage(cites)).toEqual([{ page: 5, endPage: 6, quote: 'Cut.', more: [{ quote: 'Short.' }] }]);
  });

  it('marks a passage cited twice only once, and passes over one with no words', () => {
    const cites = [{ page: 2 }, { page: 2, quote: '' }, { page: 2, quote: 'Same.' }, { page: 2, quote: 'Same.' }];
    expect(onePerPage(cites)).toEqual([{ page: 2, quote: 'Same.' }]);
  });

  it('gives no chip for no source', () => {
    expect(onePerPage([])).toEqual([]);
  });
});

describe('passagesAt', () => {
  it('reads only passages that are words, each ending on the next page at most', () => {
    const value = [
      { quote: 'Kept.' },
      { quote: 'Cut.', endPage: 4 },
      { quote: 'Far.', endPage: 9 },
      { quote: '' },
      { quote: 7 },
      null,
    ];
    expect(passagesAt(value, 3)).toEqual([{ quote: 'Kept.' }, { quote: 'Cut.', endPage: 4 }, { quote: 'Far.' }]);
  });

  it('reads none from what is no list', () => {
    expect(passagesAt(undefined, 1)).toEqual([]);
    expect(passagesAt({ quote: 'No.' }, 1)).toEqual([]);
  });
});
