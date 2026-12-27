// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  checkedGame,
  fromLookup,
  isSection,
  mergeDetails,
  previewedDetails,
  type Details,
  type GameRowType,
} from '../../api/_resolvers/gameDetails';

// The owner's details and a preview's, field by field: exact answers on both sides of each check.

const base: Details = { min: 2, max: 4, mins: 60, from: 30, desc: 'old', kw: [] };
const IMG = 'https://cf.geekdo-images.com/abc/pic1.jpg';
const merged = (raw: unknown) => {
  const result = mergeDetails(base, raw);
  return result.ok ? result.details : result.error;
};
const previewed = (raw: unknown) => {
  const result = previewedDetails(raw);
  return result.ok ? result.details : result.error;
};

describe('mergeDetails', () => {
  const players = expect.stringContaining('players must be whole numbers') as string;

  it('refuses a count that isn’t a whole number, on either end', () => {
    for (const bad of ['3', null, 2.5]) {
      expect(merged({ min: bad })).toEqual(players);
      expect(merged({ max: bad })).toEqual(players);
    }
    expect(merged({ min: 3, max: 3 })).toMatchObject({ min: 3, max: 3 });
  });

  it('clears the section on null, and keeps it when the type isn’t sent', () => {
    expect(isSection('party')).toBe(true);
    expect(mergeDetails({ ...base, section: 'party' }, { type: null })).toStrictEqual({
      ok: true,
      details: { ...base, section: undefined },
    });
    expect(mergeDetails({ ...base, section: 'party' }, {})).toStrictEqual({
      ok: true,
      details: { ...base, section: 'party' },
    });
    expect(merged({ type: 'party' })).toMatchObject({ section: 'party' });
  });

  it('takes only a known id as a section', () => {
    expect(isSection('nowhere')).toBe(false);
    expect(isSection(['party'])).toBe(false);
    expect(isSection(undefined)).toBe(false);
  });
});

describe('previewedDetails', () => {
  const none = { min: 1, max: expect.any(Number) as number, mins: 0, from: 0, desc: '', kw: [] };

  it('adds no key for what the preview left out or sent as null', () => {
    const empty = previewedDetails({});
    const nulled = previewedDetails({ bggId: null, year: null, img: null, section: null, weight: null });
    for (const result of [empty, nulled]) {
      expect(result.ok && result.details).toEqual(none);
      for (const key of ['bggId', 'year', 'img', 'weight']) expect(result.ok && key in result.details).toBe(false);
    }
  });

  it('keeps each when it passes', () => {
    const all = { bggId: 13, year: 1995, img: IMG, section: 'party', weight: 2.5 };
    expect(previewed(all)).toMatchObject(all);
  });

  it.each([
    [{ bggId: '13' }, 'bggId must be a positive whole number'],
    [{ bggId: 1.5 }, 'bggId must be a positive whole number'],
    [{ bggId: 0 }, 'bggId must be a positive whole number'],
    [{ year: '1995' }, 'year must be a whole number'],
    [{ year: 1.5 }, 'year must be a whole number'],
    [{ year: 10000 }, 'year must be a whole number'],
    [{ img: { length: 1, toString: (): string => IMG } }, 'img must be a BoardGameGeek image URL'],
    [{ img: `${IMG}?${'a'.repeat(500)}` }, 'img must be a BoardGameGeek image URL'],
    [{ img: 'https://example.com/a.jpg' }, 'img must be a BoardGameGeek image URL'],
    [{ section: 'nowhere' }, 'unknown wishlist type'],
    [{ weight: 6 }, 'weight must be from 1 to 5'],
  ])('refuses %j', (raw, error) => {
    expect(previewed(raw)).toBe(error);
  });
});

describe('fromLookup', () => {
  const found = { bggId: 13, name: 'Catan', min: 3, max: 4, mins: 90, desc: 'd', kw: [], section: undefined };

  it('keeps a year and picture only when the lookup gave them', () => {
    const bare = fromLookup(found as never);
    expect('year' in bare).toBe(false);
    expect('img' in bare).toBe(false);
    expect(fromLookup({ ...found, year: 1995, img: IMG } as never)).toMatchObject({ year: 1995, img: IMG });
  });
});

describe('checkedGame', () => {
  const game = (status: GameRowType['status']) => ({ name: 'Catan', status }) as GameRowType;

  it('says “not on the wishlist” only when the wishlist alone was asked for', () => {
    expect(() => checkedGame(game('owned'), ['wanted'])).toThrow('Catan is not on the wishlist');
    const elsewhere = () => checkedGame(game('owned'), ['arriving']);
    expect(elsewhere).toThrow(/^Catan is (?!not on the wishlist)/);
    expect(() => checkedGame(game('owned'), ['wanted', 'arriving'])).toThrow(/^Catan is (?!not on the wishlist)/);
    expect(checkedGame(game('wanted'), ['wanted']).name).toBe('Catan');
  });
});
