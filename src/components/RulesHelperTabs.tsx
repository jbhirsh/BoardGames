// The Rule Helper card's three tabs (RulesHelper.tsx).
import type { ReactNode } from 'react';
import type { useSetupCard } from '../hooks/useSetupCard';
import { hasTopics, howtoLinesOf, type cardsOf } from '../data/gameCards';
import { countMatters } from '../data/setupLines';
import { FIRST_GAME } from '../utils/kingdomCards';
import { isFirstKingdom } from '../hooks/useKingdomTable';
import { cameFromPage } from '../utils/fromList';
import { cardBooks, type Rulebook } from '../utils/rulebooks';
import type { bookGroups } from '../utils/versions';
import { ytURL } from '../utils/urls';
import type { Game, SubGame } from '../data/types';
import CalculatorNote from './CalculatorNote';
import GameEnd from './GameEnd';
import HowToPlay from './HowToPlay';
import CardPictures from './CardPictures';
import SetupCard from './SetupCard';
import type { endView, howtoView } from './rulesHelperState';
import { must } from '../../shared/must.ts';

/** The step of Dominion's setup card that names the rulebook's first-game cards, by the card's key. */
const FIRST_GAME_STEPS: Readonly<Record<string, string | undefined>> = { dominion: 'first-game' };

/** The step on each Dominion setup card that the Kingdom pop-up is opened from, by the card's key. */
const KINGDOM_STEPS: Readonly<Record<string, string | undefined>> = {
  dominion: 'kingdom',
  'dominion.intrigue': 'randomizers',
};

type Cited = { part?: string; page: number; quote?: string; endPage?: number };
type Howto = NonNullable<ReturnType<typeof cardsOf>>['howto'];
type Setup = ReturnType<typeof useSetupCard>;

export function HowtoTab({
  game,
  book,
  howto,
  view,
  setup,
  tutorial,
  failed,
  onPlayers,
  onExperienced,
  onOpen,
}: {
  game: Game;
  book: Rulebook;
  howto: Howto | undefined;
  view: ReturnType<typeof howtoView>;
  setup: Setup;
  tutorial: string | undefined;
  failed: boolean;
  onPlayers: (n: number) => void;
  onExperienced: (experienced: boolean) => void;
  onOpen: (c: Cited) => void;
}) {
  return (
    <CardPictures game={game.slug} long>
      <HowToPlay
        // The house rules start open alone, and closed once the card is here.
        key={howto ? 'card' : 'house'}
        house={game.houseRules}
        lines={howto ? howtoLinesOf(howto, view.players, view.experienced, cardBooks(game)) : []}
        topics={howto && hasTopics(howto)}
        counts={view.counts}
        players={view.players}
        onPlayers={onPlayers}
        tutorial={tutorial && howto ? ytURL(tutorial) : undefined}
        levels={
          howto && view.hasLevels
            ? { experienced: view.experienced, onChange: setup?.hasLevels ? setup.setExperienced : onExperienced }
            : undefined
        }
        pdf={book.pdf}
        label={book.label}
        readerFailed={failed}
        onOpen={(c) => onOpen({ ...c, part: book.part })}
      />
    </CardPictures>
  );
}

export function SetupTab({
  game,
  book,
  cardKey,
  group,
  setup,
  deck: { deckGame, gameCount, setDeckCount },
  crewed,
  firstPath,
  pathname,
  failed,
  hasHowto,
  onHowto,
  onBook,
  onKingdom,
  onOpen,
}: {
  game: Game;
  book: Rulebook;
  cardKey: string;
  group: NonNullable<ReturnType<typeof bookGroups>>[number] | undefined;
  setup: NonNullable<Setup>;
  deck: { deckGame: SubGame | undefined; gameCount: number | null; setDeckCount: (n: number) => void };
  /** A campaign picker says who plays, so the card asks no count. */
  crewed: boolean;
  firstPath: string;
  pathname: string;
  failed: boolean;
  hasHowto: boolean;
  onHowto: () => void;
  onBook: (part: string | undefined) => void;
  onKingdom: (step: string, preset?: readonly string[]) => void;
  onOpen: (c: Cited) => void;
}) {
  return (
    <SetupCard
      game={game}
      setup={setup}
      readerFailed={failed}
      fixedCount={crewed || deckGame !== undefined}
      deckCount={
        deckGame && countMatters(setup.card)
          ? {
              counts: Array.from({ length: deckGame.max - deckGame.min + 1 }, (_, i) => deckGame.min + i),
              players: gameCount,
              onChoose: setDeckCount,
            }
          : undefined
      }
      bookChoice={
        group && group.ask ? { ask: group.ask, items: group.books, current: book.part, onPick: onBook } : undefined
      }
      onNext={hasHowto ? onHowto : undefined}
      chooseCards={{
        lineId: KINGDOM_STEPS[cardKey],
        label: isFirstKingdom(cardKey, setup) ? 'Recommended Kingdom cards' : 'Choose Kingdom cards',
        onOpen: () => onKingdom(must(KINGDOM_STEPS[cardKey])),
      }}
      firstGame={{
        lineId: FIRST_GAME_STEPS[cardKey],
        onUse: () => onKingdom(must(FIRST_GAME_STEPS[cardKey]), FIRST_GAME),
      }}
      whoStarts={{ to: firstPath, state: cameFromPage(pathname) }}
      onOpen={onOpen}
    />
  );
}

export function EndTab({
  game,
  book,
  view,
  noPoints,
  calculatorNote,
  scorePath,
  pathname,
  failed,
  onPlayers,
  onOpen,
  result,
}: {
  game: Game;
  book: Rulebook;
  view: ReturnType<typeof endView>;
  noPoints: string | undefined;
  calculatorNote: Extract<NonNullable<ReturnType<typeof cardsOf>>['calculator'], { type: unknown }> | undefined;
  scorePath: string | null;
  pathname: string;
  failed: boolean;
  onPlayers: (n: number) => void;
  onOpen: (c: Cited) => void;
  /** The campaign's question about how it ended. */
  result?: ReactNode;
}) {
  const { ruleCounts, players, lines } = view;
  return (
    <GameEnd
      lines={lines}
      picker={
        ruleCounts?.differ
          ? {
              counts: ruleCounts.counts,
              players,
              onChoose: onPlayers,
              // Its eight counts share one row, a little under a tap target each.
              lintOk:
                game.slug === 'analyze-me' ? 'tap-area: Jess 2026-12-25 kept the player buttons in one row' : undefined,
            }
          : undefined
      }
      score={scorePath ? { to: scorePath, state: cameFromPage(pathname) } : undefined}
      intro={noPoints}
      extra={
        <>
          {result}
          {calculatorNote?.type === 'needs-custom' && (
            <CalculatorNote game={game.name} slug={game.slug} calculator={calculatorNote} ruleLines={[]} />
          )}
        </>
      }
      pdf={book.pdf}
      label={book.label}
      readerFailed={failed}
      // A rule line with no part of its own cites the book on screen; a setup step, the game's.
      onOpen={(c) => onOpen({ ...c, part: c.part ?? book.part })}
    />
  );
}
