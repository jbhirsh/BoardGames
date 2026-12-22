import { useState } from 'react';
import type { PollEntry } from '../utils/poll';
import CardEditButton from './CardEditButton';
import DifficultyMeta from './DifficultyMeta';
import GamePopup from './GamePopup';
import KeywordRow from './KeywordRow';
import LineMeta from './LineMeta';
import PhoneLine from './PhoneLine';
import PollVote from './PollVote';
import { fromGame } from '../utils/editTarget';
import { gameAnchor } from '../utils/heroCovers';

/**
 * One game on a poll's page (#291): the collection's own phone row (PhoneLine,
 * as GameLine draws it) with the vote tick where Play is, and under the meta
 * line who ticked it. A tap opens the collection's pop-up (GamePopup); a game
 * a friend added has none, and says who added it, from BoardGameGeek.
 */
export default function PollGameRow({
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
  const [open, setOpen] = useState(false);
  const game = entry.game;
  return (
    <PhoneLine
      id={gameAnchor(entry.key)}
      img={entry.img}
      edit={game && <CardEditButton name={game.name} target={() => fromGame(game)} />}
      name={entry.name}
      headingLevel={2}
      meta={
        <LineMeta players={entry.players} dur={entry.dur} difficulty={game && <DifficultyMeta item={game} bars />} />
      }
      awards={entry.awards}
      tags={
        game ? (
          <KeywordRow tiny keywords={game.kw} className="mt-2" />
        ) : entry.addedBy ? (
          <p className="mt-2 text-[12px] wrap-anywhere text-text3">Added by {entry.addedBy}</p>
        ) : undefined
      }
      action={<PollVote name={entry.name} voters={voters} ticked={ticked} onTick={onTick} />}
      isOpen={open}
      onToggle={() => game && setOpen((o) => !o)}
    >
      {open && game && <GamePopup game={game} onClose={() => setOpen(false)} />}
    </PhoneLine>
  );
}
