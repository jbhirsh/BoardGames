// What the rules page (RulesPage.tsx) shows around its Rule Helper. That is the header, and what
// stands in for a game or a rulebook it can't show.
import { focusTarget } from '../client/focus';
import { Link } from 'react-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { pageArt } from '../data/deckIcons';
import { difficultyOf } from '../utils/difficulty';
import { findGame } from '../utils/subPages';
import { rulebookPath, chatParts, chatScope, starterQuestions } from '../utils/rulebooks';
import { citedPage, linkCitations, mentionedRulebooks } from '../utils/citations';
import { RulesChatPanel } from './RulesChat';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { cameFromPage } from '../utils/fromList';
import { KINGDOM_SIZE, pickedIn, setsFor } from '../utils/kingdomCards';
import type { usePageSetup } from '../hooks/usePageSetup';
import type { RulesView } from './rulesView';
import { FactPills, KeywordsLine } from './HeaderFacts';
import DifficultyMeta from './DifficultyMeta';
import { DiceIcon } from './TimerIcons';
import HelperTimer from './HelperTimer';
import RulesHelper from './RulesHelper';
import RulebookTabs from './RulebookTabs';
import RulePieces from './RulePieces';
import KingdomSheet from './KingdomSheet';
import PageHeader from './PageHeader';
import { headerActionsClass, headerButtonClass, headerButtonLiveClass } from './sharedClasses';
import { must, present } from '../../shared/must.ts';

type Game = NonNullable<ReturnType<typeof findGame>>;
type Book = ReturnType<typeof import('../utils/rulebooks').rulebooks>[number];

/** The header's tools. Two sit side by side, three or more centered in two columns. */
export function HeaderActions({
  game,
  view,
  pathname,
  wordCheckerOpen,
  onWordChecker,
}: {
  game: Game;
  view: RulesView;
  pathname: string;
  wordCheckerOpen: boolean;
  onWordChecker: () => void;
}) {
  const { pickable, setupHere, firstPath, headerButtonCount } = view;
  if (headerButtonCount === 0) return null;
  return (
    <div className={`${headerActionsClass(headerButtonCount)}`}>
      {/* With a setup card, Pick a player is under its steps; only games without keep it here. */}
      {pickable && !setupHere && (
        <Link className={`${headerButtonClass} ${headerButtonLiveClass}`} to={firstPath} state={cameFromPage(pathname)}>
          <DiceIcon /> Pick a player
        </Link>
      )}
      {game.slug === WORD_CHECKER_GAME && (
        <button
          className={`${headerButtonClass} ${headerButtonLiveClass}`}
          onClick={onWordChecker}
          aria-expanded={wordCheckerOpen}
        >
          {wordCheckerOpen ? 'Close Word Checker' : 'Word Checker'}
        </button>
      )}
    </div>
  );
}

export function RulesHeader({
  game,
  book,
  view,
  deckGame,
  controls,
  actions,
}: {
  game: Game;
  book: Book;
  view: RulesView;
  deckGame: NonNullable<Game['subgames']>[number] | undefined;
  controls: ReactNode;
  actions: ReactNode;
}) {
  const { aloneBook, sub, hasHelper } = view;
  // The header's facts are the game's, or those of the game inside it the page is turned to.
  const facts = sub ?? game;
  return (
    <PageHeader
      title={deckGame ? deckGame.name : aloneBook ? book.name : game.name}
      desc={book.short}
      art={deckGame ? { name: deckGame.name, img: pageArt(game, deckGame) } : game}
      tight={hasHelper}
      pills={
        <FactPills
          players={facts.players}
          dur={facts.dur}
          difficulty={<DifficultyMeta item={sub && difficultyOf(sub) !== null ? sub : game} bars labelled />}
        />
      }
      keywords={<KeywordsLine kw={sub?.kw ?? game.kw} />}
      controls={controls}
    >
      {actions}
    </PageHeader>
  );
}

/** The Kingdom pop-up, opened from a setup step, which it ticks once ten cards are chosen. */
export function KingdomStep({
  expansion,
  step,
  setup,
  title,
  picked,
  onChange,
  onClose,
}: {
  expansion: boolean;
  title: string;
  step: string;
  setup: ReturnType<typeof usePageSetup>['setup'];
  picked: string[];
  onChange: (picked: string[]) => void;
  onClose: () => void;
}) {
  return (
    <KingdomSheet
      expansion={expansion}
      title={title}
      picked={picked}
      onChange={onChange}
      onClose={() => {
        onClose();
        // Ten cards chosen: the step it was opened from is done.
        if (!present(setup).ticked.has(step) && pickedIn(picked, setsFor(expansion)) === KINGDOM_SIZE)
          present(setup).tick(step);
      }}
    />
  );
}

/** The page's chat, its answers' links resolved against the rulebook each was asked on. */
export function PageChat({
  game,
  book,
  books,
  arrival,
  failed,
  saved,
  onCite,
  onAnswer,
  onAway,
}: {
  game: Game;
  book: Book;
  books: readonly Book[];
  arrival: object | undefined;
  failed: boolean;
  saved: boolean | 'asking';
  onCite: (href: string, ...quotes: readonly string[]) => boolean;
  onAnswer: (answer: string, askedOn: Book) => void;
  onAway: (() => void) | undefined;
}) {
  // The asked-on rulebook (its part, '' for the game's own), which an answer's links resolve against.
  const askedOn = (tab: string | undefined) => must(books.find((b) => (b.part ?? '') === tab));
  return (
    <RulesChatPanel
      slug={game.slug}
      gameName={book.kind === undefined ? game.name : book.label}
      parts={chatParts(game, book)}
      scope={chatScope(game, book)}
      tab={book.part ?? ''}
      linksFor={(answer, tab) =>
        mentionedRulebooks(answer, game, askedOn(tab)).map((b) => ({
          label: b.label,
          to: rulebookPath(game.slug, b.part),
          state: arrival,
        }))
      }
      citeLinks={(answer, tab) => linkCitations(answer, game, askedOn(tab))}
      isCitation={(href) => citedPage(href, game) !== null}
      onCite={failed ? undefined : onCite}
      onAnswer={(answer, tab) => onAnswer(answer, askedOn(tab))}
      starters={starterQuestions(game, book)}
      rulebookFailed={failed}
      rulebookSaved={saved}
      onAway={onAway}
    />
  );
}

/** The Rule Helper, with the owner's campaign tab while she may have one. */
export function HelperCard({
  view,
  admin,
  queued,
  onQueued,
  part,
  ...props
}: {
  view: RulesView;
  admin: boolean;
  queued: readonly string[];
  onQueued: (id: string) => void;
  part: string | undefined;
} & Pick<
  ComponentProps<typeof RulesHelper>,
  | 'game'
  | 'book'
  | 'group'
  | 'arrival'
  | 'cards'
  | 'deck'
  | 'picks'
  | 'picker'
  | 'failed'
  | 'onKingdom'
  | 'frame'
  | 'ask'
>) {
  const { noPoints, calculatorNote, scorePath, gameEnd, campaign, setupHere, tutorial, firstPath } = view;
  const [used, setUsed] = useState(props.frame.open);
  if (props.frame.open && !used) setUsed(true);
  const openTimer = () => {
    props.picks.setTab('timer');
    // The rule's timer goes out of sight with its tab, so focus follows to the Timer tab.
    requestAnimationFrame(() => focusTarget(document, 'timer'));
  };
  return (
    <HelperTimer slug={props.game.slug} part={part} onOpenTab={openTimer}>
      <RulePieces slug={props.game.slug} part={part} wanted={used}>
        <RulesHelper
          {...props}
          part={part}
          setupHere={setupHere}
          end={{ noPoints, calculatorNote, scorePath, gameEnd }}
          campaign={campaign ? (admin ? 'ready' : 'loading') : null}
          campaignPlays={{ queued, onQueued }}
          tutorial={tutorial}
          firstPath={firstPath}
        />
      </RulePieces>
    </HelperTimer>
  );
}

/** A tab a rulebook, where there are several. */
export function BookTabs({
  game,
  books,
  current,
  arrival,
}: {
  game: Game;
  books: Book[];
  current: string;
  arrival: ComponentProps<typeof RulebookTabs>['arrival'];
}) {
  return books.length > 1 && <RulebookTabs slug={game.slug} books={books} current={current} arrival={arrival} />;
}
