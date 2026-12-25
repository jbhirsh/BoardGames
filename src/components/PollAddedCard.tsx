import type { PollEntry } from '../utils/poll';
import CollectionCard from './CollectionCard';
import PollVote from './PollVote';
import { gameAnchor } from '../utils/heroCovers';

/**
 * A friend's added game on a poll (tablet up): CollectionCard with a tick,
 * no keywords, pages or pop-up.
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
      footerActions
      actions={<PollVote name={entry.name} voters={voters} ticked={ticked} onTick={onTick} wide />}
    />
  );
}
