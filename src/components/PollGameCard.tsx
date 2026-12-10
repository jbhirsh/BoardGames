import type { PollEntry } from '../utils/poll';
import CollectionCard from './CollectionCard';
import DifficultyMeta from './DifficultyMeta';
import GamePopup from './GamePopup';
import PollVote from './PollVote';
import { pageArt } from '../data/deckIcons';
import { fromGame } from '../utils/editTarget';
import { useVersionPager } from '../hooks/useVersionPager';
import { gameAnchor } from '../utils/heroCovers';
import type { Game } from '../data/types';

/**
 * A shelf game on a poll's page from the tablet up: the collection's own card
 * (CollectionCard, as GameCard draws it) with the vote tick where Play sits.
 */
export default function PollGameCard({
  game,
  entry,
  voters,
  ticked,
  onTick,
}: {
  game: Game;
  entry: PollEntry;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
}) {
  const pager = useVersionPager(game);
  const { cur, shown } = pager;
  return (
    <CollectionCard
      anchor={gameAnchor(game.slug)}
      name={shown.name}
      players={shown.players}
      dur={shown.dur}
      difficulty={!cur && <DifficultyMeta item={game} bars />}
      keywords={cur?.kw ?? game.kw}
      art={pageArt(game, cur)}
      awards={cur ? undefined : game.awards}
      Heading="h2"
      pager={pager}
      editTarget={() => fromGame(game)}
      short={shown.short}
      actions={<PollVote name={entry.name} voters={voters} ticked={ticked} onTick={onTick} />}
      popup={(close) => <GamePopup game={game} shown={shown} onClose={close} />}
    />
  );
}
