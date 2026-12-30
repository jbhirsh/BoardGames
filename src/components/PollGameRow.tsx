import { useState } from 'react';
import type { PollEntry } from '../utils/poll';
import CardEditButton from './CardEditButton';
import DifficultyMeta from './DifficultyMeta';
import GamePopup from './GamePopup';
import KeywordRow from './KeywordRow';
import LineMeta from './LineMeta';
import PhoneLine from './PhoneLine';
import PollVote from './PollVote';
import { withCover } from './growPopup';
import { fromGame } from '../utils/editTarget';
import { gameAnchor } from '../utils/heroCovers';

/**
 * A poll game's phone row (#291): PhoneLine with tick and voters. Tap opens
 * GamePopup; friends' games say who added them.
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
      onToggle={() => game && withCover(() => setOpen((o) => !o), gameAnchor(entry.key))}
    >
      {open && game && <GamePopup game={game} onClose={() => withCover(() => setOpen(false))} />}
    </PhoneLine>
  );
}
