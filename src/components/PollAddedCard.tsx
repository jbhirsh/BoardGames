import type { PollEntry } from '../utils/poll';
import CollectionCard from './CollectionCard';
import PollVote from './PollVote';
import { gameAnchor } from '../utils/heroCovers';

/**
 * A game a friend added from BoardGameGeek, on a poll's page from the tablet
 * up: the same card as a shelf game's (CollectionCard), in the same grid
 * cell, with the vote tick where Play sits. It has no keywords, no pages and
 * no pop-up, and its one line says who added it.
 */
export default function PollAddedCard({
  entry,
  voters,
  ticked,
  onTick,
}: {
  entry: PollEntry;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
}) {
  return (
    <CollectionCard
      anchor={gameAnchor(entry.key)}
      name={entry.name}
      players={entry.players}
      dur={entry.dur}
      keywords={[]}
      art={entry.img}
      awards={entry.awards}
      Heading="h2"
      short={entry.addedBy ? `Added by ${entry.addedBy}` : ''}
      actions={<PollVote name={entry.name} voters={voters} ticked={ticked} onTick={onTick} />}
    />
  );
}
