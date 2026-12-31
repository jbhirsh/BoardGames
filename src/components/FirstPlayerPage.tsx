import { useParams, useSearchParams } from 'react-router';
import { useGames } from '../context/useGames';
import { tableFactsOf, timerPathOf, type TableFacts } from '../data/gameCards';
import { useFillHeight } from '../hooks/useFillHeight';
import { useIsPhone } from '../hooks/useIsPhone';
import { useWakeLock } from '../hooks/useWakeLock';
import { cardBooks, rulebookPath } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';
import FirstPlayerPicker, { type FirstPlayerRule } from './FirstPlayerPicker';
import Notice from './Notice';
import PageHeader from './PageHeader';
import ScorePadFrame from './ScorePadFrame';

/**
 * /first/:slug? (#422): who goes first. A slug shows its game's art,
 * rulebook rule and timer link. Without one, any game. Screen stays on
 * (useWakeLock).
 */
export default function FirstPlayerPage() {
  const { slug } = useParams<{ slug?: string }>();
  return slug === undefined ? <AnyGame /> : <GamesFirstPlayer slug={slug} />;
}

/**
 * The picker's column, ending where the page's padding starts, so the page itself has nothing to
 * scroll. `data-fill` (on the column) trims that padding on a phone.
 */
function useFitHeight() {
  return useFillHeight(useIsPhone() ? 12 : 64);
}

function AnyGame() {
  useWakeLock(true);
  const { ref, height } = useFitHeight();
  return (
    <>
      <title>Who goes first · The Game Room</title>
      <PageHeader title="Who goes first" desc="Pick who starts, for any game" art={false} />
      <div
        ref={ref}
        className="-mt-2 flex flex-col gap-4"
        style={{ minHeight: height }}
        role="group"
        aria-label="Who goes first"
        data-fill
      >
        <FirstPlayerPicker />
      </div>
    </>
  );
}

/** The named starting team (Poetry's Glad), which leaves one of its players to pick. */
function startingRule({ startingTeam, teamNames }: TableFacts): FirstPlayerRule | undefined {
  if (!startingTeam || !teamNames) return undefined;
  return { rule: startingTeam.text, page: startingTeam.sources[0]?.page, within: teamNames[0] };
}

function GamesFirstPlayer({ slug }: { slug: string }) {
  // ?game= names a tab or a Card Deck game. This page reads its setup card, where it has one.
  const [search] = useSearchParams();
  const part = search.get('game') ?? undefined;
  const games = useGames();
  const { ref, height } = useFitHeight();
  const game = findGame(games, slug);
  const facts = tableFactsOf(games.cards, slug, part);
  const rule = startingRule(facts);
  // The quote's book counts from the card it is on: the tab's own, or the game's.
  const source = facts.startingTeam?.sources[0];
  const fromTab = games.cards?.get(`${slug}.${part}`)?.setup?.startingTeam;
  // A deck's game or a version reads only its own book, so it has no list from cardBooks.
  const books = game && (cardBooks(game, fromTab && part) ?? [part]);
  const book = source && books?.[source.book - 1];
  // No page chip for a book past the list, as on a card's own lines.
  const past = source && books && source.book > books.length;
  return (
    <ScorePadFrame
      name={game?.name ?? slug}
      art={game}
      loading={!game && (games.stale || games.collectionStatus === 'loading')}
      title="Who goes first"
      wide
    >
      <div
        ref={ref}
        // A rule box takes 82px or more from the wheel, so its rows and panel may be smaller.
        className="-mt-2 flex flex-col gap-4 has-data-rule:[--above:82px] has-data-rule:[--row-min:34px]"
        style={{ minHeight: height }}
        role="group"
        aria-label="Who goes first"
        data-fill
      >
        {games.cardsStatus === 'failed' && (
          <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }}>
            Setup and score cards didn't load.
          </Notice>
        )}
        <FirstPlayerPicker
          rule={past ? rule && { ...rule, page: undefined } : rule}
          rulebookHref={rulebookPath(slug, book, rule?.page)}
          teamPlay={facts.teams === true}
          timerHref={timerPathOf(games.cards, slug, part)}
        />
      </div>
    </ScorePadFrame>
  );
}
