import { useState } from 'react';
import LogPlaySheet from './LogPlaySheet';
import PlayGamePicker from './PlayGamePicker';
import type { PlayGame } from '../utils/playGames';

interface Props {
  /** The games the play may be of: one opens its sheet at once, several ask which first. */
  games: readonly PlayGame[];
  onQueued?: (id: string) => void;
  onClose: () => void;
}

/**
 * Log a play (#627), wherever it starts: the play's sheet (LogPlaySheet),
 * after the game picker when more than one game could be meant (the log
 * page's whole shelf, or a box of games, whose play is of a game inside it).
 */
export default function LogPlayFlow({ games, onQueued, onClose }: Props) {
  const [picked, setPicked] = useState<PlayGame | null>(games.length === 1 ? games[0] : null);
  return picked ? (
    <LogPlaySheet game={picked} onQueued={onQueued} onClose={onClose} />
  ) : (
    <PlayGamePicker games={games} onPick={setPicked} onClose={onClose} />
  );
}
