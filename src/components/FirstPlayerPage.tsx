import { useParams, useSearchParams } from 'react-router';
import { useGames } from '../context/useGames';
import { firstPlayerRule, teamPlay } from '../data/firstPlayerRules';
import { timerPreset } from '../data/timers';
import { useFillHeight } from '../hooks/useFillHeight';
import { useWakeLock } from '../hooks/useWakeLock';
import { rulebookPath } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';
import FirstPlayerPicker from './FirstPlayerPicker';
import PageHeader from './PageHeader';
import ScorePadFrame from './ScorePadFrame';

/**
 * /first/:slug? (#422): who goes first, on its own page. With a game's slug
 * it is that game's page, under its box art, with the game's own rule from
 * its rulebook where it has one, and after a pick a "Start the timer"
 * link when the game has a timer (data/timers.ts); with no slug it is the
 * picker for any game. The screen stays on while it is open, as the score
 * pads' do (useWakeLock).
 */
export default function FirstPlayerPage() {
  const { slug } = useParams<{ slug?: string }>();
  return slug === undefined ? <AnyGame /> : <GamesFirstPlayer slug={slug} />;
}

function AnyGame() {
  useWakeLock(true);
  const { ref, height } = useFillHeight();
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
      >
        <FirstPlayerPicker />
      </div>
    </>
  );
}

function GamesFirstPlayer({ slug }: { slug: string }) {
  // A Card Deck game's own page links here with ?game=<its slug>, which decides whether Team is offered.
  const [search] = useSearchParams();
  const part = search.get('game');
  const games = useGames();
  const { ref, height } = useFillHeight();
  const game = findGame(games, slug);
  return (
    <ScorePadFrame
      name={game?.name ?? slug}
      art={game}
      loading={!game && games.collectionStatus === 'loading'}
      title="Who goes first"
      wide
    >
      <div
        ref={ref}
        className="-mt-2 flex flex-col gap-4"
        style={{ minHeight: height }}
        role="group"
        aria-label="Who goes first"
      >
        <FirstPlayerPicker
          rule={firstPlayerRule(slug)}
          rulebookHref={rulebookPath(slug, undefined, firstPlayerRule(slug)?.page)}
          teamPlay={teamPlay(slug, part ?? undefined)}
          timerHref={timerPreset(slug) ? `/timer/${slug}` : undefined}
        />
      </div>
    </ScorePadFrame>
  );
}
