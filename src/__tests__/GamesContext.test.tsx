import { describe, it, expect, vi, afterEach } from 'vitest';
import { urlOf } from './helpers/urlOf';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GamesProvider } from '../context/GamesContext';
import { useGames } from '../context/useGames';
import { askGamesEarly } from '../client/gamesQuery';
import { COMING_SOON, SHELF } from './helpers/collection';
import { stubGraphql, gqlError } from './helpers/graphqlFetch';
import { gamesAnswer, WISHLIST } from './helpers/wishlist';

function Probe() {
  const games = useGames();
  const catan = games.collection.find((g) => g.slug === 'catan');
  return (
    <>
      <p>
        {games.loaded ? 'loaded' : 'waiting'}
        {games.failed ? ' failed' : ''} {games.wishlist.length} wishlist, Catan {String(catan?.weight)}
      </p>
      <p>
        collection {games.collectionStatus}: {games.collection.length} on the shelf, {games.comingSoon.length} coming
      </p>
      <p>cards for {[...(games.cards?.keys() ?? [])].join(',') || 'none'}</p>
      <p>cards {games.cardsStatus}</p>
      <button onClick={games.reload}>reload</button>
    </>
  );
}

const renderProbe = () =>
  render(
    <GamesProvider>
      <Probe />
    </GamesProvider>,
  );

/** A stand-in for navigator.serviceWorker, which jsdom lacks, that can say a worker took control. */
function stubServiceWorker() {
  const worker = new EventTarget();
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
  return {
    takeControl: () => act(() => void worker.dispatchEvent(new Event('controllerchange'))),
    restore: () => Reflect.deleteProperty(navigator, 'serviceWorker'),
  };
}

/** The calls a fetch spy saw for one query, by its name in the address. */
const asksOf = (spy: ReturnType<typeof stubGraphql>, name = 'Games') =>
  spy.mock.calls.filter(([input]) => new URL(urlOf(input), 'http://x').searchParams.get('operationName') === name);

describe('GamesProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks the games query once, by GET, and gives the wishlist and the collection BGG's data", async () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    const spy = stubGraphql({
      Games: () => gamesAnswer([], [{ bggId: catan.bgg!, summary: null, weight: 2.3, honours: [] }]),
    });
    renderProbe();
    expect(screen.getByText(/^waiting 0 wishlist, Catan undefined$/)).toBeInTheDocument();
    expect(await screen.findByText(`loaded ${WISHLIST.length} wishlist, Catan 2.3`)).toBeInTheDocument();
    expect(asksOf(spy)).toHaveLength(1);
    expect(urlOf(spy.mock.calls[0][0])).toMatch(/^\/api\/graphql\?query=/);
  });

  it('reads the approved cards by game, leaving out one that is not a card of its kind', async () => {
    stubGraphql({
      Games: () =>
        gamesAnswer([], undefined, [
          {
            gameId: 'azul',
            kind: 'scoring',
            body: '{"rules":[{"id":"r","text":"Most points wins","outcome":"win","book":1,"page":6,"quote":"The most points wins"}]}',
          },
          { gameId: 'risk', kind: 'calculator', body: '{"type":"sheet"}' },
        ]),
    });
    renderProbe();
    expect(await screen.findByText('cards for azul')).toBeInTheDocument();
  });

  it("asks for the cards apart, so the games don't wait for them", async () => {
    let answer!: () => void;
    const held = new Promise<void>((done) => (answer = done));
    const spy = stubGraphql({
      Games: () => gamesAnswer(),
      ApprovedCards: () => held.then(() => ({ approvedCards: gamesAnswer().games.cards })),
    });
    renderProbe();
    expect(await screen.findByText(new RegExp(`^collection loaded`))).toBeInTheDocument();
    expect(screen.getByText('cards loading')).toBeInTheDocument();
    expect(screen.getByText('cards for none')).toBeInTheDocument();
    answer();
    expect(await screen.findByText('cards loaded')).toBeInTheDocument();
    expect(screen.queryByText('cards for none')).not.toBeInTheDocument();
    expect(asksOf(spy, 'ApprovedCards')).toHaveLength(1);
  });

  it('says the cards failed, the collection still loaded, and keeps them through a failed reload', async () => {
    let fail = true;
    stubGraphql({
      Games: () => gamesAnswer(),
      ApprovedCards: () => (fail ? gqlError('down', 'UNAVAILABLE', 503) : { approvedCards: gamesAnswer().games.cards }),
    });
    renderProbe();
    expect(await screen.findByText('cards failed')).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(`^collection loaded`))).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    // Asking again reads as loading, not as still failed.
    expect(screen.getByText('cards loading')).toBeInTheDocument();
    expect(await screen.findByText('cards loaded')).toBeInTheDocument();
    const shown = screen.getByText(/^cards for /).textContent;
    fail = true;
    await act(() => Promise.resolve(fireEvent.click(screen.getByRole('button', { name: 'reload' }))));
    expect(screen.getByText('cards loaded')).toBeInTheDocument();
    expect(screen.getByText(/^cards for /).textContent).toBe(shown);
  });

  it('holds the collection loading until the answer, then splits it into the shelf and Coming Soon', async () => {
    stubGraphql({ Games: () => gamesAnswer() });
    renderProbe();
    expect(screen.getByText('collection loading: 0 on the shelf, 0 coming')).toBeInTheDocument();
    expect(
      await screen.findByText(`collection loaded: ${SHELF.length} on the shelf, ${COMING_SOON.length} coming`),
    ).toBeInTheDocument();
  });

  it('says the collection failed when no answer comes, and loads it on a reload that brings one', async () => {
    let fail = true;
    stubGraphql({ Games: () => (fail ? gqlError('down', 'UNAVAILABLE', 503) : gamesAnswer()) });
    renderProbe();
    expect(await screen.findByText('collection failed: 0 on the shelf, 0 coming')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    expect(
      await screen.findByText(`collection loaded: ${SHELF.length} on the shelf, ${COMING_SOON.length} coming`),
    ).toBeInTheDocument();
  });

  it('says the collection failed, never none, for a saved answer from before the query carried it', async () => {
    // The service worker's last answer, saved by a client that didn't ask for `collection`.
    const { games } = gamesAnswer();
    stubGraphql({ Games: () => ({ games: { wishlist: games.wishlist, bgg: games.bgg } }) });
    renderProbe();
    // The wishlist it carries still shows; the collection says it didn't load.
    expect(await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`))).toBeInTheDocument();
    expect(screen.getByText('collection failed: 0 on the shelf, 0 coming')).toBeInTheDocument();
  });

  it("says the collection failed, never a shorter or wrong list, for an answer with a status this build doesn't know", async () => {
    // A newer API's status: read as a shelf game it would be a wrong list.
    const { games } = gamesAnswer();
    const [first, ...rest] = games.collection;
    stubGraphql({
      Games: () => ({ games: { ...games, collection: [{ ...first, status: 'SOLD' }, ...rest] } }),
    });
    renderProbe();
    expect(await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`))).toBeInTheDocument();
    expect(screen.getByText('collection failed: 0 on the shelf, 0 coming')).toBeInTheDocument();
  });

  it("asks a reload for the network's answer, past the service worker's saved copy, and the first ask not", async () => {
    const spy = stubGraphql({ Games: () => gamesAnswer() });
    renderProbe();
    await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`));
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    for (const name of ['Games', 'ApprovedCards']) {
      await waitFor(() => expect(asksOf(spy, name)).toHaveLength(2));
      expect(asksOf(spy, name)[0][1]).not.toHaveProperty('cache');
      expect(asksOf(spy, name)[1][1]).toHaveProperty('cache', 'reload');
    }
  });

  it('asks once more, through the service worker, when it takes control, so it saves an answer', async () => {
    const worker = stubServiceWorker();
    try {
      const spy = stubGraphql({ Games: () => gamesAnswer() });
      renderProbe();
      await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`));
      expect(spy).toHaveBeenCalledTimes(2);
      worker.takeControl();
      await waitFor(() => expect(spy).toHaveBeenCalledTimes(4));
      // Not a reload: the worker answers both, and keeps the answers.
      for (const [, init] of spy.mock.calls.slice(2)) expect(init).not.toHaveProperty('cache');
    } finally {
      worker.restore();
    }
  });

  it('takes the ask main.tsx began as the page loaded, rather than asking again, and asks afresh after', async () => {
    const spy = stubGraphql({ Games: () => gamesAnswer() });
    askGamesEarly();
    expect(spy).toHaveBeenCalledTimes(2);
    const { unmount } = renderProbe();
    expect(await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`))).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
    unmount();
    // The early asks are spent: another provider asks for itself.
    renderProbe();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(4));
  });

  it('settles on a failure with an empty wishlist, marked failed, and a failed reload keeps what it had, unmarked', async () => {
    let fail = true;
    stubGraphql({ Games: () => (fail ? gqlError('down', 'UNAVAILABLE', 503) : gamesAnswer()) });
    renderProbe();
    // Failed, with nothing to show: the wishlist says so.
    expect(await screen.findByText(/^loaded failed 0 wishlist/)).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    expect(await screen.findByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`))).toBeInTheDocument();
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    await waitFor(() =>
      expect(screen.getByText(new RegExp(`^loaded ${WISHLIST.length} wishlist`))).toBeInTheDocument(),
    );
    expect(
      screen.getByText(`collection loaded: ${SHELF.length} on the shelf, ${COMING_SOON.length} coming`),
    ).toBeInTheDocument();
  });
});

describe('GamesProvider, trying again', () => {
  afterEach(() => vi.restoreAllMocks());

  it('goes back to loading while a reload after a failure is out', async () => {
    let calls = 0;
    stubGraphql({
      Games: () => {
        calls += 1;
        if (calls === 1) throw new Error('down');
        return new Promise(() => {});
      },
    });
    renderProbe();
    expect(await screen.findByText(/collection failed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    expect(screen.getByText(/^waiting 0 wishlist/)).toBeInTheDocument();
    expect(screen.getByText(/collection loading/)).toBeInTheDocument();
  });
});
