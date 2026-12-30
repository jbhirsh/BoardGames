import { useState } from 'react';
import LogPlaySheet from './LogPlaySheet';
import PlayGamePicker from './PlayGamePicker';
import type { PlayGame } from '../utils/playGames';
import { must } from '../../shared/must.ts';

interface Props {
  /** The games the play may be of: one opens its sheet at once, several ask which first. */
  games: readonly PlayGame[];
  onQueued?: (id: string) => void;
  onClose: () => void;
}

/**
 * Log a play (#627): LogPlaySheet, after a game picker when several games
 * could be meant.
 */
export default function LogPlayFlow({ games, onQueued, onClose }: Props) {
  const [picked, setPicked] = useState<PlayGame | null>(games.length === 1 ? must(games[0]) : null);
  return picked ? (
    <LogPlaySheet game={picked} onQueued={onQueued} onClose={onClose} />
  ) : (
    <PlayGamePicker games={games} onPick={setPicked} onClose={onClose} />
  );
}
