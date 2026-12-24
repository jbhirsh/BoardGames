import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useParams, useLocation, useNavigate, Link, Navigate, type Location } from 'react-router';
import { useGames } from '../context/useGames';
import { useItemFilter } from '../context/useFilter';
import { focusTarget } from '../client/focus';
import { useSetupCard } from '../hooks/useSetupCard';
import { useTableCount } from '../hooks/useTableCount';
import { isDeck } from '../utils/filterGames';
import { pageArt } from '../data/deckIcons';
import DeckOverview from './DeckOverview';
import PlayersPopup from './PlayersPopup';
import { blankVersions, bookGroups, hasVersionPager, versionPages } from '../utils/versions';
import BlankVersionPage from './BlankVersionPage';
import type { PagerControls } from '../hooks/useVersionPager';
import PopupPager from './PopupPager';
import { FactPills, KeywordsLine } from './HeaderFacts';
import DifficultyMeta from './DifficultyMeta';
import { difficultyOf } from '../utils/difficulty';
import { countMatters } from '../data/setupLines';
import {
  cardsOf,
  howtoLinesOf,
  isNote,
  ruleCountsOf,
  ruleLinesOf,
  seatsOfGame,
  setupCardOf,
  withExtension,
} from '../data/gameCards';
import CalculatorNote from './CalculatorNote';
import { findGame, scoreLink } from '../utils/subPages';
import {
  cardBooks,
  rulebooks,
  rulebookPath,
  chatParts,
  chatScope,
  citedPageParam,
  starterQuestions,
} from '../utils/rulebooks';
import { citationsIn, citedPage, linkCitations, mentionedRulebooks } from '../utils/citations';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { ytURL } from '../utils/urls';
import { ClockIcon, DiceIcon } from './TimerIcons';
import { timerPreset } from '../data/timers';
import { fixedFirstPlayer } from '../data/firstPlayerRules';
import { shownKind } from '../utils/subgames';
import RulesChatProvider, { AskAiPill, RulesChatPanel } from './RulesChat';
import RulebookChanges from './RulebookChanges';
import RuleHelper, { RuleHelperToggle, type HelperTab } from './RuleHelper';
import GameEnd from './GameEnd';
import WordChecker from './WordChecker';
import SetupCard from './SetupCard';
import HowToPlay from './HowToPlay';
import KingdomSheet from './KingdomSheet';
import { FIRST_GAME, KINGDOM_SIZE, pickedIn, setsFor } from '../utils/kingdomCards';
import { useKingdomPicks } from '../hooks/useKingdomPicks';
import Notice from './Notice';
import NotFoundPage from './NotFoundPage';
import { RulesFallback } from './RouteFallback';
import PageHeader from './PageHeader';
import { revealInStrip } from '../client/revealInStrip';
import { useScrollEdges } from '../hooks/useScrollEdges';
import { formatSize } from '../utils/fileSize';
import { backToPage, cameFromList, cameFromPage, FROM_LIST } from '../utils/fromList';
import { head, outOfReach, savedCopy, waitsForSave } from '../pdfjs/saved';
import { useOnline } from '../hooks/useOnline';
import { useOfflineSave } from '../hooks/useOfflineSave';
import { CANT_SHOW } from './cantShow';
import SaveOffline from './SaveOffline';
import { DownloadIcon, OpenIcon } from './RulebookIcons';
import {
  headerActionsClass,
  headerButtonClass,
  headerButtonLiveClass,
  kindChipClass,
  kindClasses,
  pdfNoteClass,
  tapTargetClass,
  toolButtonClass,
  fewerWordsClass,
} from './sharedClasses';

// The page draws the rulebook itself, searchable, on every screen: phones
// can't show an embedded PDF (Android Chrome shows nothing, iOS Safari only
// the first page), and a desktop's viewer can't be moved to a cited page
// reliably or have a passage marked. pdf.js is large, so it loads with the
// rules page rather than with the app.
const PdfReader = lazy(() => import('./PdfReader'));

// Said in place of a rulebook that can't be shown: one the browser can't
// show, whose file the links above still give (CANT_SHOW), or one that
// isn't saved on this device and has no network to come from, whose links
// are gone too. Opening one with signal saves it, unless it is a large one
// (or the browser saves data), which waits for its Save for offline button.
const notSaved = (bytes: number | null) => (
  <div className={`pb-6 ${fewerWordsClass}`}>
    <Notice tone="info">
      {waitsForSave(bytes) ? (
        // Named as its button reads: "Save offline" on a phone.
        <>
          Not saved on this device yet. Tap Save <span className="rules-wide">for </span>offline next time you have
          signal.
        </>
      ) : (
        'Not saved on this device yet. Open it once with signal.'
      )}
    </Notice>
  </div>
);

/**
 * Falls back to a note if the reader fails to load or throws (its chunk is
 * gone after a deploy, or the browser can't run it), so the rest of the
 * rules page (the chat, the link to the PDF) keeps working.
 */
class ReaderBoundary extends Component<
  { children: ReactNode; pdf: string; note: ReactNode; onFail: (pdf: string) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail(this.props.pdf);
  }
  render() {
    return this.state.failed ? this.props.note : this.props.children;
  }
}

/**
 * The PDF's HEAD, asked once for each reader (`attempt` counts them), and
 * `reached`, whether the network answered it, which a reader that fails
 * asks (see outOfReach) rather than sending a second HEAD after the first,
 * so one that fails on a dead network is told so sooner.
 */
function usePdfHead(pdf: string, attempt: number, wanted: boolean) {
  const answer = useRef<{ pdf: string; attempt: number; reached: Promise<boolean> } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    answer.current = { pdf, attempt, reached: head(pdf, controller.signal).then((res) => res !== null) };
    return () => controller.abort();
  }, [pdf, attempt, wanted]);
  /** Whether the network answered this reader's HEAD, or a new one if it hasn't been sent. */
  return useCallback((of: string, at: number) => {
    const a = answer.current!;
    return a.pdf === of && a.attempt === at ? a.reached : head(of).then((res) => res !== null);
  }, []);
}

/**
 * Whether the rulebook is saved on this device, for the chat's offline
 * notice and the Save for offline button. Asked again as the browser goes
 * offline, since one read online may have been saved meanwhile (a small
 * one as it is read, any by that button): 'asking' meanwhile, unless it
 * was saved already (which a copy stays). On another tab, the last answer
 * stands until this one's comes, so a notice up doesn't lose its sentence
 * and get it back.
 */
function useSaved(pdf: string, online: boolean): boolean | 'asking' {
  const [known, setKnown] = useState<{ pdf: string; online: boolean; saved: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void savedCopy(pdf).then((saved) => {
      if (live) setKnown({ pdf, online, saved });
    });
    return () => {
      live = false;
    };
  }, [pdf, online]);
  if (known === null) return 'asking';
  if (known.pdf === pdf && known.online !== online && !known.saved) return 'asking';
  return known.saved;
}

// How far the tab strip's edges fade; a tab within this of either side is
// partly hidden. The strip takes it as --strip-fade, for its fade and its
// scroll padding, so the fade and the scrolling here can't disagree.
const STRIP_FADE = 48;

// The strip fades at an end with more tabs past it: without it, a tab cut at
// the edge ("Monster Box 2 EXPA") gave no sign the strip scrolls. The fade
// is drawn from the strip's own fade-start and fade-end marks, so it can't
// disagree with them. A mask's black is only opacity, not a colour, so it
// holds in both themes.
const stripFadeClass =
  '[&.fade-end]:mask-[linear-gradient(to_right,var(--color-black)_calc(100%-var(--strip-fade)),transparent)] [&.fade-start]:mask-[linear-gradient(to_left,var(--color-black)_calc(100%-var(--strip-fade)),transparent)] [&.fade-start.fade-end]:mask-[linear-gradient(to_right,transparent,var(--color-black)_var(--strip-fade),var(--color-black)_calc(100%-var(--strip-fade)),transparent)]';

/** What a setup line's chip calls an add-on's rulebook: its short name, "5–6" for "5–6 Player Extension". */
const chipName = (addOn: { name: string; rulesLabel?: string }) =>
  addOn.rulesLabel ?? addOn.name.replace(' Player Extension', '');

/** The step of Dominion's setup card that names the rulebook's first-game cards, by the card's key. */
const FIRST_GAME_STEPS: Readonly<Record<string, string | undefined>> = { dominion: 'first-game' };

/** The step on each Dominion setup card that the Kingdom pop-up is opened from, by the card's key. */
const KINGDOM_STEPS: Readonly<Record<string, string | undefined>> = {
  dominion: 'kingdom',
  'dominion.intrigue': 'randomizers',
};

/** Scrolls the tab strip sideways to its chosen tab, clear of the faded edge. */
function scrollToChosenTab(strip: HTMLElement) {
  const tab = strip.querySelector<HTMLElement>('[aria-current="page"]');
  if (tab) strip.scrollLeft = Math.max(0, tab.offsetLeft - strip.offsetLeft - STRIP_FADE);
}

/** The page, kept per game: the setup card's saved state is read once, so another game's page starts it afresh. */
export default function RulesPage() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  // A deck's games are pages of their own (each with its own count and setup), the deck's overview another.
  const deck = isDeck(findGame(useGames(), slug)?.subgames);
  return <RulesPageFor key={deck ? `${slug}/${part ?? ''}` : slug} />;
}

/**
 * /rules/:slug/:part?: a game's rulebooks and the Rule Helper. A
 * game with more than one rulebook (rulebooks(): its own, its further
 * `moreRules`, then each game inside it with one, `rulesLabel` naming a
 * tab) gets a tab per rulebook, in a strip that fades at an end with more
 * past it and opens scrolled to the chosen one. Tabs, and the chat's links
 * to them, replace rather than push, passing on the router state the page
 * was reached with, so the page is one history entry however many tabs are
 * read. `?page=N` (citedPageParam) has the reader scroll to page N.
 *
 * Under the header (with the score calculator or word checker beside the
 * assistant's button, for a game that has one) and the tab strip, if any,
 * come the setup card, when the game has one; the chat (RulesChat), which
 * says what it reads for the tab on screen (chatScope) and offers three
 * starters shaped by it (starterQuestions); then the house rules, folded, on
 * every tab, always right above the rulebook; then the reader (PdfReader), whose toolbar holds the
 * search and, at its right, the tab's Save for offline item (SaveOffline,
 * useOfflineSave), Download PDF with its size (from the build) and Open PDF
 * in the browser's own viewer. A printout gets a note in the reader's place.
 *
 * A rulebook that fails to load is checked (outOfReach): not saved, and no
 * network, it says so (notSaved) and the toolbar's links go, being dead too;
 * otherwise it says to download the PDF instead (CANT_SHOW). The failure is
 * this tab's alone, and a failed reader is remounted when the browser comes
 * back online, so one that failed offline loads by itself.
 */
function RulesPageFor() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  // Passed on by the tabs and the chat's links to them, which replace rather
  // than push: a game's rules page is one step in history however many tabs
  // are read, so Back (ours, or the browser's) lands where the visitor came
  // from. A citation's state also carries the words it closes (showCited).
  const { state, search, key, pathname }: Location<unknown> = useLocation();
  // A tool's page the rules were opened from (backTo) is kept across the tabs too, so Back still lands there.
  const backTo = backToPage(state);
  const arrival = cameFromList(state) ? FROM_LIST : backTo === undefined ? undefined : cameFromPage(backTo);
  const quote = (state as { quote?: unknown } | null)?.quote;
  const endPage = (state as { endPage?: unknown } | null)?.endPage;
  const navigate = useNavigate();
  // The page a citation asked the reader to show (see showCited). The
  // location's key tells one tap from the next, so a second tap on the same
  // citation, after scrolling away, still jumps.
  const citedAt = citedPageParam(search);
  const games = useGames();
  const game = findGame(games, slug);
  const [wordCheckerOpen, setWordCheckerOpen] = useState(false);
  // A game with a base and add-ons is set once (players, version) instead of
  // paged with dots and arrows (PopupPager) instead of tabs.
  const versioned = game !== undefined && hasVersionPager(game);
  const filterPlayers = useItemFilter().players;
  // A game inside a deck is set by its own count, kept here (the deck's overview chooses it for the game, or it is asked for in a pop-up).
  const deck = game !== undefined && isDeck(game.subgames);
  const deckGame = deck ? game.subgames!.find((s) => s.slug === part) : undefined;
  const [deckCount, setDeckCount] = useTableCount(deckGame ? `${slug}.${part}` : null);
  // A game that seats one count only (Euchre: 4) has nothing to ask.
  const onlyCount = deckGame && deckGame.min === deckGame.max ? deckGame.min : null;
  const gameCount =
    onlyCount ??
    (deckGame && deckCount !== null && deckCount >= deckGame.min && deckCount <= deckGame.max ? deckCount : null);
  const [dismissed, setDismissed] = useState(false);
  const closePopup = () => setDismissed(true);
  const [chatOpen, setChatOpen] = useState(false);
  // The Rule Helper card (#624): open when asked, or at first when the setup card asks for a count (Catan's) before anything else.
  const [helperChoice, setHelperChoice] = useState<boolean | null>(null);
  const [helperTabChoice, setHelperTab] = useState<HelperTab | null>(null);
  // The setup step the Kingdom pop-up was opened from, while it is open.
  const [kingdomStep, setKingdomStep] = useState<string | null>(null);
  const cardKey = `${slug}${part === undefined ? '' : `.${part}`}`;
  const [kingdomPicked, setKingdomPicked] = useKingdomPicks();
  // The cards the owner approved for the game (#517): its setup and score cards.
  // A game inside it, or a tab, may have a card of its own (#575), kept under `game.part`; a part with none shows the game's.
  const partCards = games.cards?.get(`${slug}.${part}`);
  const stored = cardsOf(games.cards, slug ?? '', part);
  // What adds to the game (an expansion, an extension, a tab) cites its own rulebook as book 1, which its chips name.
  const addOn = game?.subgames?.find((s) => s.slug === part);
  const moreRules = game?.moreRules?.find((r) => r.slug === part);
  const tabAt =
    addOn?.kind === 'expansion' || addOn?.kind === 'extension'
      ? { slug: addOn.slug, label: chipName(addOn) }
      : addOn
        ? undefined
        : moreRules && { slug: moreRules.slug, label: moreRules.label };
  const tab = partCards?.setup ? tabAt : undefined;
  // A part with no card of its own shows the game's, drafted from the game's books.
  const booksOf = (own: unknown) => game && cardBooks(game, own ? part : undefined);
  // A part's own approved card, else the game's, for the saved table's count, else the player filter's (null for a game with none).
  const approvedSetup = partCards?.setup ?? stored?.setup;
  const tabSetup = approvedSetup ? setupCardOf(approvedSetup, tab, booksOf(partCards?.setup)) : undefined;
  // An extension's page asks for the count first, as the base game's does with it (withExtension).
  const ownSetup = tabSetup && addOn?.kind === 'extension' ? { ...tabSetup, asks: true } : tabSetup;
  // The game's own tab also seats the counts only its extension does, with the extension's steps (Catan's 5 and 6).
  const extension = part === undefined ? game?.subgames?.find((s) => s.kind === 'extension') : undefined;
  const extensionSetup = extension && games.cards?.get(`${slug}.${extension.slug}`)?.setup;
  const storedSetup =
    ownSetup && extension && extensionSetup
      ? withExtension(
          ownSetup,
          setupCardOf(
            extensionSetup,
            { slug: extension.slug, label: chipName(extension) },
            cardBooks(game!, extension.slug),
          ),
        )
      : ownSetup;
  const setup = useSetupCard(
    partCards?.setup ? `${slug}.${part}` : (slug ?? ''),
    deckGame ? (gameCount ?? 0) : filterPlayers,
    storedSetup,
  );
  const [firstSetupOpen] = useState(setup?.picking ?? false);
  // The count picker swapping for the list unmounts the
  // control that had focus: the Rule Helper button takes it then, if nothing else has.
  const setupShape = setup ? `${setup.picking}` : null;
  const lastShape = useRef(setupShape);
  useEffect(() => {
    if (lastShape.current === setupShape) return;
    lastShape.current = setupShape;
    if (document.activeElement === document.body) focusTarget(document, 'setup');
  }, [setupShape]);
  // The players pop-up opens with the page, so there is no opener to give focus back to: the Rule Helper button takes it when the pop-up closes.
  const popupOpen = Boolean(deckGame && gameCount === null && !dismissed && setup && countMatters(setup.card));
  const wasOpen = useRef(popupOpen);
  useEffect(() => {
    const closed = wasOpen.current && !popupOpen;
    wasOpen.current = popupOpen;
    if (closed) focusTarget(document, 'setup');
  }, [popupOpen]);
  // What was picked beside the Setup card, on How to play or Game end (#426): a count the Setup card can't show (it has none, or ignores the count), and How to play's level where the Setup card has none. A count is kept only while the Setup card's own count is the one it was picked against, on the rulebook tab it was picked on.
  const [howtoOwn, setHowtoOwn] = useState<{ n: number; against: number | null; part?: string } | null>(null);
  const [howtoExperienced, setHowtoExperienced] = useState(false);
  // The rulebook that couldn't be shown, and whether that was for want of a
  // network (outOfReach): undefined until that is known. Forgotten when the
  // reader opens another (a tab back to it gets a fresh reader, which may
  // well load), and when the network comes back, which gives it another go.
  const [failure, setFailure] = useState<{ pdf: string; unreachable?: boolean } | null>(null);
  // Readers given that other go: a new one each, keyed by it.
  const [attempt, setAttempt] = useState(0);
  // The page an answer cites in another tab's rulebook, which the reader
  // opens and draws out of sight while the answer is read (see warmCited).
  const [warm, setWarm] = useState<readonly { src: string; page: number }[]>([]);
  const books = game ? rulebooks(game) : [];
  const book = books.find((b) => b.part === part);
  // A game that plays on box after box (Hogwarts Battle): its header's pager turns between the game and its add-ons, and the setup card asks which game or box, so it has no tab strip.
  const groups = game ? bookGroups(game) : null;
  const group = groups?.find((g) => g.books.some((b) => b.pdf === book?.pdf));
  if (failure !== null && failure.pdf !== book?.pdf) setFailure(null);
  const reached = usePdfHead(book?.pdf ?? '', attempt, book !== undefined);
  const size = book?.bytes ?? null;
  const online = useOnline();
  const saved = useSaved(book?.pdf ?? '', online);
  const offline = useOfflineSave(book?.pdf ?? '', size, saved, online);
  const readerFails = useCallback(
    (pdf: string) => {
      // This failure, and not one after it, is what the answer is for.
      const mine = { pdf };
      setFailure(mine);
      void outOfReach(pdf, () => reached(pdf, attempt)).then((unreachable) =>
        setFailure((f) => (f === mine ? { pdf, unreachable } : f)),
      );
    },
    [reached, attempt],
  );
  // A rulebook that failed has another go when the network comes back:
  // one that failed for want of it then loads by itself. While the reader
  // on screen has failed, citations open the PDF again (a jump would land
  // on the note that it can't be shown); a fresh reader, on another tab or
  // that other go, takes them again.
  const failed = failure !== null;
  useEffect(() => {
    if (!failed) return;
    const retry = () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed]);
  const [edges, stripRef, strip] = useScrollEdges();
  // A deck has a dozen tabs; on a phone the chosen one can sit past the
  // edge of the strip, so bring it into view, clear of the faded edge. Once
  // per tab, not per render: the strip re-renders as it scrolls (its fades
  // follow), and a ref callback would snap it back each time. scrollIntoView
  // would also scroll the page to bring the strip itself into view.
  useEffect(() => {
    if (strip) scrollToChosenTab(strip);
  }, [strip, book?.pdf]);

  // The collection comes with the games query: until it is in, the page
  // waits behind its grey header, and with no answer at all it says so,
  // rather than call a game it hasn't seen not found.
  if (!game && games.collectionStatus === 'loading') return <RulesFallback />;
  if (!game && games.collectionStatus === 'failed') {
    return (
      <>
        <title>Rules · The Game Room</title>
        <h1 className="sr-only">Rules</h1>
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }} className="mt-4">
          The rules didn't load. Check your connection and try again.
        </Notice>
      </>
    );
  }
  // Together, the two not-found pages below are where opensRulesPage is
  // false, which is where PageFrame draws no frame.
  if (!game) {
    return (
      <NotFoundPage
        title="Game not found"
        message="We don't have a rulebook at this address. Pick a game from the collection to read its rules."
      />
    );
  }
  if (deck && part === undefined) return <DeckOverview game={game} arrival={arrival} />;

  // A game on its way may have no rulebook yet: its page is its header and a line saying so (sending it to its own first
  // tab, as below, would only come back here). Anything else with no rulebook has no page.
  if (books.length === 0) {
    if (game.arriving === undefined) {
      return (
        <NotFoundPage
          title="No rulebook yet"
          message={`We don't have the rulebook for ${game.name} yet. It will be here once we do.`}
        />
      );
    }
    return (
      <>
        <title>{`${game.name} · The Game Room`}</title>
        <PageHeader title={game.name} desc={game.short} art={game} />
        <Notice tone="info">{`No rulebook for ${game.name} yet. It will be here once we do.`}</Notice>
      </>
    );
  }

  // The pager of a game with add-ons, turned to the page at `part`: its rulebooks, then the add-ons that have none (blankVersions).
  const versionPager = (at: string | undefined): PagerControls => {
    const pages = versionPages(game);
    return {
      name: pages[0]!.label,
      fitting: pages.slice(1).map((p) => ({ name: p.label })),
      pages: pages.length,
      at: pages.findIndex((p) => p.part === at),
      go: (to) =>
        navigate(rulebookPath(game.slug, pages[(to + pages.length) % pages.length]!.part), {
          replace: true,
          state: arrival,
        }),
    };
  };
  const blank = !book && versioned ? blankVersions(game).find((s) => s.slug === part) : undefined;
  if (blank) return <BlankVersionPage game={game} sub={blank} pager={versionPager(part)} />;

  // An unknown tab goes to the game's own rulebook rather than a not-found
  // page: the game is real, only the tab is wrong.
  if (!book) return <Navigate replace to={rulebookPath(game.slug)} />;

  /**
   * The rulebook an answer was asked on, by the tab the chat recorded with
   * it (its part, '' for the game's own), which its links are read against.
   */
  const askedOn = (tab: string | undefined) => books.find((b) => (b.part ?? '') === tab)!;

  // The calculator for this tab's game, a deck's Hearts having its own; else the game's (scoreLink).
  const scorePath = scoreLink(games.cards, game.slug, book.part);
  // A game with no playable calculator shows its Scoring Rules here, since no pad has them (a co-op's, a game that keeps its own score). A co-op's `none` card says first that no points are kept, and a `needs-custom` card adds its note.
  const noCalculator = scorePath === null;
  const calculatorNote = noCalculator && isNote(stored?.calculator) ? stored.calculator : undefined;
  // The header's facts are the game's, or those of the game inside it the page is turned to.
  const sub = game.subgames?.find((s) => s.slug === part);
  const facts = sub ?? game;
  // Only true of a co-operative game: Speed or Werewolf keep no points either, and have winners and losers.
  const noPoints =
    calculatorNote?.type === 'none' && (sub?.kw ?? game.kw).includes('cooperative')
      ? 'No points are kept. You win or lose together.'
      : undefined;

  // This tab's rulebook, if it couldn't be shown (failure is only ever this
  // tab's): nothing said until it is known why, so one note doesn't give
  // way to another.
  const unreachable = failure?.unreachable === true;
  let failNote: ReactNode = CANT_SHOW;
  if (failure && failure.unreachable === undefined) failNote = null;
  else if (unreachable) failNote = notSaved(size);

  // The file's own controls: in the reader's toolbar once it is up, and in
  // a row of their own while it loads or if it can't be shown, when they
  // are all there is.
  const fileLinks = unreachable ? undefined : (
    <span className={`flex items-center gap-3 ${fewerWordsClass}`}>
      {offline.state !== null && (
        <SaveOffline
          pdf={book.pdf}
          state={offline.state}
          hidden={offline.hidden}
          sized={size !== null}
          onSave={offline.save}
        />
      )}
      <a href={book.pdf} download className={`${toolButtonClass} ${tapTargetClass}`}>
        <DownloadIcon />
        <span className="sr-only">
          Download PDF
          {size !== null && (
            <>
              {' '}
              <span id="rules-download-size">{formatSize(size)}</span>
            </>
          )}
        </span>
      </a>
      <a href={book.pdf} target="_blank" rel="noopener noreferrer" className={`${toolButtonClass} ${tapTargetClass}`}>
        <OpenIcon />
        <span className="sr-only">Open PDF</span>
      </a>
    </span>
  );
  const linksRow = fileLinks && <div className="mb-2 flex justify-end gap-1">{fileLinks}</div>;

  /**
   * A citation of one of the game's rulebooks opens it in the reader rather
   * than as a raw PDF in a new tab (which a phone downloads, on Android, or
   * shows only the first page of, on iOS): its tab, in place in history as
   * the tab strip goes, at ?page=N, where the reader scrolls to the page and
   * marks the passage that the answer's words (`quote`) point to. They ride
   * in the router state, not the URL, so a shared ?page=N link opens at the
   * page with nothing marked. The chat isn't keyed by tab, so the answer
   * stays. The window stays put (preventScrollReset) until the reader moves
   * it: scrolled to the top first, it would only have to come back down.
   * The chat hands over citations only (isCitation), and leaves a click
   * meant for a new tab to the browser.
   */
  const showCited = (href: string, quote: string) => {
    const cited = citedPage(href, game)!;
    navigate(rulebookPath(game.slug, cited.book.part, cited.page), {
      replace: true,
      state: { ...arrival, quote },
      preventScrollReset: true,
    });
    return true;
  };

  /**
   * Once an answer has come in, the first page it cites in another tab's
   * rulebook is got ready, so a tap on it jumps there sooner: on a phone the
   * worker takes seconds over a page full of pictures. One, so a rulebook
   * the reader already shows isn't let go for it (two are kept open). Not
   * once the reader has failed, when a citation opens the PDF itself.
   */
  const warmCited = (answer: string, tab?: string) => {
    if (failed) return;
    const other = citationsIn(answer, game, askedOn(tab)).find((c) => c.book.pdf !== book.pdf);
    setWarm(other ? [{ src: other.book.pdf, page: other.page }] : []);
  };

  // The tutorial, the tools the game has, and the AI assistant.
  // A version with a rulebook of its own (Cities & Knights) is played with its
  // own tutorial, and with its own setup card or none (never the base game's).
  const aloneBook = versioned && book.kind !== undefined && book.kind !== 'extension';
  const tutorial = aloneBook ? game.subgames!.find((s) => s.slug === book.part)!.yt || game.yt : game.yt;
  const setupHere = aloneBook && !partCards?.setup ? null : setup;
  // The How to play tab of the Rule Helper (#426): the game's own approved card, on its own rulebook's tab. Its count and New players / Experienced choice are the Setup card's where the game has one (picked on either, shown on both), else its own count.
  const howtoJson = book.part === undefined ? stored?.howto : undefined;
  const howtoPlayers =
    howtoOwn && howtoOwn.against === (setup?.players ?? null) ? howtoOwn.n : (setup?.players ?? null);
  const howtoHasLevels = setup?.hasLevels || howtoJson?.lines.some((l) => l.level !== null) === true;
  const howtoExperiencedNow = setup?.hasLevels ? setup.experienced : howtoExperienced;
  const howtoCounts = howtoJson?.lines.some((l) => l.counts !== null)
    ? [...new Set([...(setup?.card.counts ?? []), ...howtoJson.lines.flatMap((l) => l.counts ?? [])])].sort(
        (x, y) => x - y,
      )
    : null;
  // Once the Setup card's count or the rulebook tab changes, a count picked beside it is forgotten, so it never comes back.
  if (howtoOwn && (howtoOwn.against !== (setup?.players ?? null) || howtoOwn.part !== part)) setHowtoOwn(null);
  const choosePlayers = (n: number) => {
    // A game inside a deck has its one count, the table's.
    if (deckGame) return setDeckCount(n);
    if (setup?.card.counts.includes(n)) setup.choose(n);
    setHowtoOwn({ n, against: setup?.players ?? null, part });
  };
  // Game end reads the rules for the one count picked on any of the Rule Helper's tabs, and asks for it where the rules differ by count.
  // A game inside a deck is played only at its own seats.
  const ruleCounts = stored?.scoring
    ? ruleCountsOf(stored.scoring, setup?.card.counts ?? seatsOfGame(sub ?? game), deckGame)
    : null;
  // A setup card whose lines are the same at every count stands at its first one, which nobody picked.
  const cardPlayers = howtoOwn ? howtoPlayers : setup && countMatters(setup.card) ? setup.players : null;
  const rulesPlayers = deckGame ? gameCount : cardPlayers;
  const rulesHere = stored?.scoring ? ruleLinesOf(stored.scoring, rulesPlayers, booksOf(partCards?.scoring)) : [];
  const toggleChat = () => setChatOpen(!chatOpen);
  const gameEnd =
    (stored?.scoring?.rules.length ?? 0) > 0 ||
    noPoints !== undefined ||
    calculatorNote?.type === 'needs-custom' ||
    scorePath !== null;
  const hasHelper = Boolean(howtoJson || setupHere || gameEnd);
  const helperOpen = helperChoice ?? firstSetupOpen;
  const hasTab: Record<HelperTab, boolean> = { howto: Boolean(howtoJson), setup: Boolean(setupHere), end: gameEnd };
  // A tab picked on another rulebook part may not exist on this one: the card then opens on its first.
  const helperTab: HelperTab =
    helperTabChoice && hasTab[helperTabChoice] ? helperTabChoice : setupHere ? 'setup' : howtoJson ? 'howto' : 'end';
  // The Tutorial sits under How to play's choices; a game with no How to play card has it under the Rule Helper's tabs. Score is a button at the end of Game end.
  const headerButtonCount =
    [!fixedFirstPlayer(game.slug) && !setupHere, timerPreset(game.slug), game.slug === WORD_CHECKER_GAME].filter(
      Boolean,
    ).length + (hasHelper ? 1 : 0);

  return (
    <RulesChatProvider isOpen={chatOpen} toggle={toggleChat}>
      <title>{`${book.name} rules · The Game Room`}</title>
      {books.length > 1 && !versioned && !deck && !group && (
        <nav
          ref={stripRef}
          // Faded at an end with more tabs past it, so a cut-off strip
          // reads as one that scrolls. A pixel past the last tab: WebKit
          // scrolls only whole pixels, so a tab ending part way into one
          // could never be scrolled wholly into view.
          className={`rules-books mb-3.5 flex snap-x snap-proximity scroll-px-(--strip-fade) scrollbar-thin gap-2 overflow-x-auto pe-px pb-1 ${edges.start ? 'fade-start' : ''} ${edges.end ? 'fade-end' : ''} ${stripFadeClass}`}
          style={{ '--strip-fade': `${STRIP_FADE}px` } as CSSProperties}
          aria-label="Rulebooks"
          // A tab reached by keyboard is brought clear of the faded edges:
          // the browser leaves a partly visible one where it is, which can
          // put its focus ring under the fade.
          onFocus={(e) => revealInStrip(e.currentTarget, e.target as HTMLElement, STRIP_FADE)}
        >
          {books.map((b) => (
            <Link
              key={b.pdf}
              to={rulebookPath(game.slug, b.part)}
              replace
              state={arrival}
              // The open book's tab is drawn by its aria-current, so the look
              // and what a screen reader hears can't part.
              className="rules-book group/book inline-flex shrink-0 snap-start items-center gap-2 rounded-control border border-border bg-bg2 px-3.5 py-2 text-[14px] font-medium whitespace-nowrap text-text2 [transition:background_0.15s,color_0.15s,border-color_0.15s] hover:not-aria-[current=page]:border-blue-tint/30 hover:not-aria-[current=page]:bg-blue-bg hover:not-aria-[current=page]:text-blue aria-[current=page]:border-dark aria-[current=page]:bg-dark aria-[current=page]:text-surface"
              aria-current={b.pdf === book.pdf ? 'page' : undefined}
            >
              {b.label}
              {b.kind && shownKind(b.label, b.kind) && (
                <span
                  className={`kind-chip kind-${b.kind} ${kindChipClass} ${kindClasses[b.kind]} group-aria-[current=page]/book:bg-surface/18 group-aria-[current=page]/book:text-surface`}
                >
                  {b.kind}
                </span>
              )}
            </Link>
          ))}
        </nav>
      )}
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
        controls={
          groups && groups.length > 1 && group ? (
            <PopupPager
              pager={{
                name: groups[0]!.name,
                fitting: groups.slice(1).map((g) => ({ name: g.name })),
                pages: groups.length,
                at: groups.indexOf(group),
                go: (to) =>
                  navigate(rulebookPath(game.slug, groups[(to + groups.length) % groups.length]!.books[0]!.part), {
                    replace: true,
                    state: arrival,
                  }),
              }}
            />
          ) : (
            versioned && <PopupPager pager={versionPager(book.part)} />
          )
        }
      >
        {/* The tutorial first, the game's tools, the AI assistant last. Two sit
            side by side, top-aligned with the art and title; three or more
            make a centred two-column block, the assistant alone on the last
            row when the count is odd. */}
        <div className={`${headerActionsClass(headerButtonCount)}`}>
          {/* With a setup card, Pick a player is a button under its steps; only a game with none keeps it here. */}
          {!fixedFirstPlayer(game.slug) && !setupHere && (
            <Link
              className={`${headerButtonClass} ${headerButtonLiveClass}`}
              to={`/first/${game.slug}${deckGame ? `?game=${deckGame.slug}` : ''}`}
              state={cameFromPage(pathname)}
            >
              <DiceIcon /> Pick a player
            </Link>
          )}
          {timerPreset(game.slug) && (
            <Link
              className={`${headerButtonClass} ${headerButtonLiveClass}`}
              to={`/timer/${game.slug}`}
              state={cameFromPage(pathname)}
            >
              <ClockIcon /> Start the timer
            </Link>
          )}
          {game.slug === WORD_CHECKER_GAME && (
            <button
              className={`${headerButtonClass} ${headerButtonLiveClass}`}
              onClick={() => setWordCheckerOpen((o) => !o)}
              aria-expanded={wordCheckerOpen}
            >
              {wordCheckerOpen ? 'Close Word Checker' : 'Word Checker'}
            </button>
          )}
          {hasHelper && <RuleHelperToggle open={helperOpen} onClick={() => setHelperChoice(!helperOpen)} />}
        </div>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-start gap-4">
        {hasHelper && helperOpen && (
          <RuleHelper
            tutorial={tutorial && !howtoJson ? ytURL(tutorial) : undefined}
            setupDone={setupHere?.done}
            note={book.changes && <RulebookChanges key={book.pdf} changes={book.changes} />}
            tab={helperTab}
            onTab={setHelperTab}
            tabs={{
              howto: howtoJson && (
                <HowToPlay
                  lines={howtoLinesOf(howtoJson, howtoPlayers, howtoExperiencedNow, game && cardBooks(game))}
                  counts={howtoCounts}
                  players={howtoPlayers}
                  onPlayers={choosePlayers}
                  tutorial={tutorial ? ytURL(tutorial) : undefined}
                  levels={
                    howtoHasLevels
                      ? {
                          experienced: howtoExperiencedNow,
                          onChange: setup?.hasLevels ? setup.setExperienced : setHowtoExperienced,
                        }
                      : undefined
                  }
                  pdf={book.pdf}
                  label={book.label}
                  readerFailed={failed}
                  onOpen={(c) =>
                    navigate(rulebookPath(game.slug, book.part, c.page), {
                      replace: true,
                      state: { ...arrival, quote: c.quote, endPage: c.endPage },
                      preventScrollReset: true,
                    })
                  }
                />
              ),
              setup: setupHere && (
                <SetupCard
                  game={game}
                  setup={setupHere}
                  readerFailed={failed}
                  fixedCount={deckGame !== undefined}
                  deckCount={
                    deckGame && countMatters(setupHere.card)
                      ? {
                          counts: Array.from({ length: deckGame.max - deckGame.min + 1 }, (_, i) => deckGame.min + i),
                          players: gameCount,
                          onChoose: setDeckCount,
                        }
                      : undefined
                  }
                  bookChoice={
                    group && group.ask
                      ? {
                          ask: group.ask,
                          items: group.books,
                          current: book.part,
                          onPick: (to) => navigate(rulebookPath(game.slug, to), { replace: true, state: arrival }),
                        }
                      : undefined
                  }
                  onNext={howtoJson ? () => setHelperTab('howto') : undefined}
                  chooseCards={{
                    lineId: KINGDOM_STEPS[cardKey],
                    onOpen: () => setKingdomStep(KINGDOM_STEPS[cardKey]!),
                  }}
                  firstGame={{
                    lineId: FIRST_GAME_STEPS[cardKey],
                    onUse: () => {
                      setKingdomPicked([...FIRST_GAME]);
                      setKingdomStep(FIRST_GAME_STEPS[cardKey]!);
                    },
                  }}
                  whoStarts={{
                    to: `/first/${game.slug}${deckGame ? `?game=${deckGame.slug}` : ''}`,
                    state: cameFromPage(pathname),
                  }}
                  onOpen={(c) =>
                    // The same jump as a rules chat citation: the line's rulebook at
                    // its page, with the rulebook's own words marked (showCited).
                    navigate(rulebookPath(game.slug, c.part, c.page), {
                      replace: true,
                      state: { ...arrival, quote: c.quote, endPage: c.endPage },
                      preventScrollReset: true,
                    })
                  }
                />
              ),
              end: gameEnd && (
                <GameEnd
                  lines={rulesHere}
                  picker={
                    ruleCounts?.differ
                      ? { counts: ruleCounts.counts, players: rulesPlayers, onChoose: choosePlayers }
                      : undefined
                  }
                  score={scorePath ? { to: scorePath, state: cameFromPage(pathname) } : undefined}
                  intro={noPoints}
                  extra={
                    calculatorNote?.type === 'needs-custom' ? (
                      <CalculatorNote game={game.name} slug={game.slug} calculator={calculatorNote} ruleLines={[]} />
                    ) : undefined
                  }
                  pdf={book.pdf}
                  label={book.label}
                  readerFailed={failed}
                  onOpen={(c) =>
                    navigate(rulebookPath(game.slug, c.part ?? book.part, c.page), {
                      replace: true,
                      state: { ...arrival, quote: c.quote, endPage: c.endPage },
                      preventScrollReset: true,
                    })
                  }
                />
              ),
            }}
          />
        )}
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
          onCite={failed ? undefined : showCited}
          onAnswer={warmCited}
          starters={starterQuestions(game, book)}
          rulebookFailed={failed}
          rulebookSaved={saved}
        />
      </div>
      <AskAiPill />
      {wordCheckerOpen && <WordChecker />}
      {popupOpen && deckGame && setup && (
        <PlayersPopup
          counts={Array.from({ length: deckGame.max - deckGame.min + 1 }, (_, i) => deckGame.min + i)}
          players={gameCount}
          onSave={(n) => {
            setDeckCount(n);
            closePopup();
          }}
          onClose={closePopup}
        />
      )}
      {game.houseRules && (
        // Folded so the rulebook stays in view; the count says it's there.
        <details className="group/rules mb-4 rounded-control border border-border bg-surface">
          {/* The browser's own triangle hidden (Safari draws it with its own
                pseudo-element), and one drawn that turns when open. */}
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14px] font-semibold text-text after:ml-auto after:size-1.75 after:flex-none after:transform-[rotate(45deg)] after:border-r-2 after:border-b-2 after:border-text3 after:content-[''] after:[transition:transform_0.15s] group-open/rules:after:transform-[rotate(-135deg)] hover:text-blue focus-visible:rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&::-webkit-details-marker]:hidden">
            House rules{' '}
            <span className="rounded-control bg-bg3 px-1.75 py-px text-[12px] font-bold text-text2">
              {game.houseRules.length}
              <span className="sr-only"> rules</span>
            </span>
          </summary>
          <dl className="flex flex-col gap-3 px-4 pt-1 pb-4">
            {game.houseRules.map((r) => (
              <div key={r.name}>
                <dt className="mb-1 text-[14px] font-semibold text-text">{r.name}</dt>
                <dd className="text-[14px] leading-[1.6] text-text2">{r.text}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {/* The file's own controls ride in the reader's toolbar (download and
            open as icons, named by what they do, with the size for the
            download, from the games answer, so nobody starts a big download
            unawares; and the rulebook's place on this device: Save for
            offline, or how that stands). Not for a rulebook out of reach,
            where all of them would be dead. */}
      {!unreachable && (
        // The reader's pages draw only near the screen, so a printout of
        // this page would be empty boxes: it prints this instead.
        <p className="hidden text-[14px] text-text2 print:block">
          To print this rulebook, use Open PDF and print it from the browser’s PDF viewer.
        </p>
      )}
      <ReaderBoundary
        key={`${book.pdf}#${attempt}`}
        pdf={book.pdf}
        note={
          <>
            {linksRow}
            {failNote}
          </>
        }
        onFail={readerFails}
      >
        <Suspense
          // Named as the reader is, so the rulebook's region is there from the start: the
          // coverage crawl reads which regions a tap opened before the reader's code has loaded.
          fallback={
            <section aria-label={`${book.name} rules`}>
              {linksRow}
              <p className={pdfNoteClass}>Loading the rulebook…</p>
            </section>
          }
        >
          <PdfReader
            src={book.pdf}
            title={`${book.name} rules`}
            actions={fileLinks}
            jump={
              citedAt === null
                ? undefined
                : {
                    page: citedAt,
                    key,
                    place: books.length > 1 ? book.label : undefined,
                    quote: typeof quote === 'string' && quote !== '' ? quote : undefined,
                    // Only the page after the jump's: a quote that a page break cuts.
                    endPage: endPage === citedAt + 1 ? citedAt + 1 : undefined,
                  }
            }
            warm={warm}
            onFail={readerFails}
            failNote={failNote}
          />
        </Suspense>
      </ReaderBoundary>
      {kingdomStep !== null && (
        <KingdomSheet
          expansion={part === 'intrigue'}
          picked={kingdomPicked}
          onChange={setKingdomPicked}
          onClose={() => {
            setKingdomStep(null);
            // Ten cards chosen: the step it was opened from is done.
            if (
              !setup!.ticked.has(kingdomStep) &&
              pickedIn(kingdomPicked, setsFor(part === 'intrigue')) === KINGDOM_SIZE
            )
              setup!.tick(kingdomStep);
          }}
        />
      )}
    </RulesChatProvider>
  );
}
