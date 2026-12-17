import type { Game, SubGame } from '../data/types';
import type { PagerControls } from '../hooks/useVersionPager';
import { difficultyOf } from '../utils/difficulty';
import DifficultyMeta from './DifficultyMeta';
import { FactPills, KeywordsLine } from './HeaderFacts';
import Notice from './Notice';
import PageHeader from './PageHeader';
import PopupPager from './PopupPager';

/**
 * The page of an add-on whose rulebook isn't here (Arkham Horror's Dunwich
 * Horror, blankVersions): its game's header turned to it, the game's pager
 * to turn back, and a line saying so, as a game on its way has.
 */
export default function BlankVersionPage({ game, sub, pager }: { game: Game; sub: SubGame; pager: PagerControls }) {
  return (
    <>
      <title>{`${sub.name} · The Game Room`}</title>
      <PageHeader
        title={sub.name}
        desc={sub.short}
        art={game}
        pills={
          <FactPills
            players={sub.players}
            dur={sub.dur}
            difficulty={<DifficultyMeta item={difficultyOf(sub) !== null ? sub : game} bars labelled />}
          />
        }
        keywords={<KeywordsLine kw={sub.kw ?? game.kw} />}
        controls={<PopupPager pager={pager} />}
      />
      <Notice tone="info">{`No rulebook for ${sub.name} yet. It will be here once we do.`}</Notice>
    </>
  );
}
