// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { parseSearchItems, parseThings, searchGames, type FetchLike } from '../../api/_lib/bgg';

const SEARCH = `<items total="3">
  <item type="boardgame" id="266192"><name type="primary" value="Wingspan" /><yearpublished value="2019" /></item>
  <item type="boardgame" id="300000"><name type="primary" value="Wingspan Asia" /></item>
  <item type="boardgame" id="x"><name type="primary" value="Bad id" /></item>
</items>`;
const thing = (id: number, name: string) =>
  `<item type="boardgame" id="${id}"><thumbnail>https://cf.geekdo-images.com/${id}.jpg</thumbnail><name type="primary" value="${name}" /><description>About ${name}.</description><yearpublished value="2019" /><minplayers value="1" /><maxplayers value="5" /><playingtime value="70" /></item>`;
const THINGS = `<items>${thing(266192, 'Wingspan')}${thing(300000, 'Wingspan Asia')}</items>`;

const answer = (body: string, status = 200) => ({ status, text: () => Promise.resolve(body) });

describe('parseSearchItems', () => {
  it('reads each hit’s id, name and year, and drops one with a bad id', () => {
    expect(parseSearchItems(SEARCH)).toEqual([
      { id: 266192, name: 'Wingspan', year: 2019 },
      { id: 300000, name: 'Wingspan Asia' },
    ]);
    expect(parseSearchItems('')).toEqual([]);
  });
});

describe('parseThings', () => {
  it('reads every item of a batched answer', () => {
    expect(parseThings(THINGS).map((d) => [d.bggId, d.name])).toEqual([
      [266192, 'Wingspan'],
      [300000, 'Wingspan Asia'],
    ]);
  });
});

describe('searchGames', () => {
  it('says no-token without calling BoardGameGeek', async () => {
    const fetchLike = vi.fn();
    expect(await searchGames('wing', undefined, fetchLike)).toEqual({ outcome: 'no-token' });
    expect(fetchLike).not.toHaveBeenCalled();
  });

  it('searches, then asks for every hit in one call', async () => {
    const fetchLike = vi.fn<FetchLike>((url) =>
      Promise.resolve(answer(String(url).includes('/search') ? SEARCH : THINGS)),
    );
    const res = await searchGames('wing span', 'tok', fetchLike);
    expect(fetchLike).toHaveBeenCalledTimes(2);
    expect(String(fetchLike.mock.calls[0][0])).toContain('/search?type=boardgame&query=wing%20span');
    expect(String(fetchLike.mock.calls[1][0])).toContain('/thing?id=266192,300000');
    expect(res).toMatchObject({
      outcome: 'found',
      hits: [
        {
          id: 266192,
          name: 'Wingspan',
          year: 2019,
          min: 1,
          max: 5,
          mins: 70,
          img: 'https://cf.geekdo-images.com/266192.jpg',
        },
        { id: 300000, name: 'Wingspan Asia' },
      ],
    });
  });

  it('says no-match for no hits, and why when BoardGameGeek refuses or does not answer', async () => {
    expect(await searchGames('zz', 'tok', () => Promise.resolve(answer('<items total="0"></items>')))).toEqual({
      outcome: 'no-match',
    });
    expect(await searchGames('zz', 'tok', () => Promise.resolve(answer('', 401)))).toEqual({
      outcome: 'refused',
      status: 401,
    });
    expect(await searchGames('zz', 'tok', () => Promise.resolve(answer('', 500)))).toMatchObject({
      outcome: 'unavailable',
    });
    const second = vi.fn<FetchLike>((url) =>
      Promise.resolve(String(url).includes('/search') ? answer(SEARCH) : answer('', 500)),
    );
    expect(await searchGames('wing', 'tok', second)).toMatchObject({ outcome: 'unavailable' });
  });

  it('leaves out a game BoardGameGeek gives no name', async () => {
    const nameless = `<items>${thing(266192, 'Wingspan').replace(/<name [^>]*\/>/, '')}${thing(300000, 'Wingspan Asia')}</items>`;
    const fetchLike = vi.fn<FetchLike>((url) =>
      Promise.resolve(answer(String(url).includes('/search') ? SEARCH : nameless)),
    );
    const res = await searchGames('wing', 'tok', fetchLike);
    expect(res).toMatchObject({ outcome: 'found', hits: [{ id: 300000 }] });
  });
});
