import { pageArt } from '../data/deckIcons';
import { memo } from 'react';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import type { Game } from '../data/types';
import { gameAnchor } from '../utils/heroCovers';
import PhoneLine from './PhoneLine';
import LineMeta from './LineMeta';
import DifficultyMeta from './DifficultyMeta';
import KeywordRow from './KeywordRow';
import GamePopup from './GamePopup';
import { PlayActions } from './PlayLink';
import ArtPager from './ArtPager';
import { useVersionPager } from '../hooks/useVersionPager';
import { hasPlayPage } from '../utils/rulebooks';

interface Props {
  game: Game;
  /** Its pop-up is open. */
  isOpen: boolean;
  /** Called with the game's name and anchor, so one callback serves every line. */
  onToggle: (name: string, anchor: string) => void;
}

/** A phone list game: art, facts and tiny keywords; tap opens GamePopup, arrow plays. Memoized. */
export default memo(GameLine);

function GameLine({ game, isOpen, onToggle }: Props) {
  const close = () => onToggle(game.name, gameAnchor(game.slug));
  const pager = useVersionPager(game);
  const { shown, cur } = pager;
  return (
    <PhoneLine
      id={gameAnchor(game.slug)}
      img={pageArt(game, cur)}
      edit={<CardEditButton name={game.name} target={() => fromGame(game, cur)} />}
      artOverlay={<ArtPager pager={pager} />}
      name={shown.name}
      headingLevel={3}
      meta={
        <LineMeta players={shown.players} dur={shown.dur} difficulty={<DifficultyMeta item={cur ?? game} bars />} />
      }
      awards={game.awards}
      // Runs 44px under the Play arrow, fitting one more pill at 375px.
      tags={<KeywordRow tiny keywords={cur?.kw ?? game.kw} className="mt-2 -mr-11 min-[600px]:mr-0" />}
      short={shown.short}
      action={hasPlayPage(game) && <PlayActions game={game} />}
      isOpen={isOpen}
      onToggle={close}
    >
      {isOpen && <GamePopup game={game} shown={shown} onClose={close} />}
    </PhoneLine>
  );
}
