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
import { reportRulebookFailure } from '../client/loadFailures';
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
  tableFactsOf,
  timerPathOf,
  firstPathOf,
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
import { shownKind } from '../utils/subgames';
import RulesChatProvider, { AskAiPill, RulesChatPanel } from './RulesChat';
import RulebookChanges from './RulebookChanges';
import RuleHelper, { RuleHelperToggle, type HelperTab } from './RuleHelper';
import GameEnd from './GameEnd';
import WordChecker from './WordChecker';
import SetupCard from './SetupCard';
import HowToPlay from './HowToPlay';
import CardPictures from './CardPictures';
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

// The page draws the rulebook itself, searchable: phones can't show embedded PDFs (Android Chrome
// nothing, iOS Safari page one). Desktop viewers can't reliably jump or mark cited pages. pdf.js is
// large, so it loads with this page.
// Asked for with the page's own code, not after the games answer, as every book here needs it.
const loadReader = () => import('./PdfReader');
const PdfReader = lazy(loadReader);
// A failure is the reader's to report, when it asks again.
loadReader().catch(() => {});

// Shown for an unshowable rulebook (CANT_SHOW; links above still work), or an unsaved one offline
// (links gone). Opening with signal saves it, except large ones or data saver, which need Save for
// offline.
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
 * A note if the reader fails to load or throws (gone after deploy, unsupported browser). The chat
 * and PDF link keep working.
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
 * The PDF's HEAD, asked once per reader (`attempt`). `reached` lets a failing reader check
 * outOfReach without a second HEAD, reporting a dead network sooner.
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
 * Whether the rulebook is saved, for the offline notice and Save button. Re-asked when going
 * offline ('asking' unless already saved). Other tabs keep their last answer meanwhile, so notices
 * don't flicker.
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

// Tab strip edge fade width; a tab within it is partly hidden. Passed as --strip-fade so the fade
// and scrolling agree.
const STRIP_FADE = 48;

// Ends with more tabs past them fade; a tab cut off ("Monster Box 2 EXPA") showed no scroll hint.
// It reads the strip's fade-start and fade-end marks. Mask black is opacity, so both themes work.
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

/** The page, kept per game, so another game's page starts its choices afresh. */
export default function RulesPage() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  // A deck's games are pages of their own (each with its own count and setup), the deck's overview another.
  const deck = isDeck(findGame(useGames(), slug)?.subgames);
  return <RulesPageFor key={deck ? `${slug}/${part ?? ''}` : slug} />;
}

/**
 * /rules/:slug/:part?: a game's rulebooks and Rule Helper. Several books get a scrolling tab strip.
 * Tabs and chat links replace history, keeping router state. `?page=N` (citedPageParam) scrolls
 * there. Print gets a note.
 */
function RulesPageFor() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  // Passed by tabs and chat links, which replace history, so Back returns where the visitor came
  // from. A citation's state also carries its words (showCited).
  const { state, search, key, pathname }: Location<unknown> = useLocation();
  // A tool's page the rules were opened from (backTo) is kept across the tabs too, so Back still lands there.
  const backTo = backToPage(state);
  const arrival = cameFromList(state) ? FROM_LIST : backTo === undefined ? undefined : cameFromPage(backTo);
  const quote = (state as { quote?: unknown } | null)?.quote;
  const endPage = (state as { endPage?: unknown } | null)?.endPage;
  const navigate = useNavigate();
  // The cited page to show (showCited). The location key distinguishes taps, so tapping a citation
  // again still jumps.
  const citedAt = citedPageParam(search);
  const games = useGames();
  const game = findGame(games, slug);
  const [wordCheckerOpen, setWordCheckerOpen] = useState(false);
  // A base game with add-ons (utils/versions.ts) turns between them with the pop-up's dots and arrows
  // (PopupPager), not tabs.
  const versioned = game !== undefined && hasVersionPager(game);
  const filterPlayers = useItemFilter().players;
  // A game inside a deck keeps its own count here, chosen on the deck's overview or in a pop-up.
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
  // The Rule Helper card (#624): open when asked, or initially when the setup card needs a count first (Catan).
  const [helperChoice, setHelperChoice] = useState<boolean | null>(null);
  const [helperTabChoice, setHelperTab] = useState<HelperTab | null>(null);
  // The setup step the Kingdom pop-up was opened from, while it is open.
  const [kingdomStep, setKingdomStep] = useState<string | null>(null);
  const cardKey = `${slug}${part === undefined ? '' : `.${part}`}`;
  const [kingdomPicked, setKingdomPicked] = useKingdomPicks();
  // The owner's approved setup and score cards (#517). A part or tab may have its own (#575), keyed `game.part`;
  // otherwise the game's.
  const partCards = games.cards?.get(`${slug}.${part}`);
  const stored = cardsOf(games.cards, slug ?? '', part);
  // Expansions and tabs cite their own rulebook as book 1, which chips name.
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
  // The part's approved card, else the game's, for the saved table's count, else the player filter's (or null).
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
  // Read once the games and cards are in: a cold load mounts the page before either.
  const [firstSetupOpen, setFirstSetupOpen] = useState<boolean | null>(null);
  if (
    firstSetupOpen === null &&
    !games.stale &&
    games.collectionStatus === 'loaded' &&
    games.cardsStatus === 'loaded'
  ) {
    setFirstSetupOpen(setup?.picking ?? false);
  }
  // Swapping count picker for list unmounts the focused control. The Rule Helper button takes focus
  // if nothing else has.
  const setupShape = setup ? `${setup.picking}` : null;
  const lastShape = useRef(setupShape);
  useEffect(() => {
    const was = lastShape.current;
    lastShape.current = setupShape;
    // From no card at all the page is only arriving: nothing was swapped out from under the reader.
    if (was === null || was === setupShape) return;
    if (document.activeElement === document.body) focusTarget(document, 'setup');
  }, [setupShape]);
  // The players pop-up opens with the page, so closing it focuses the Rule Helper button.
  const popupOpen = Boolean(deckGame && gameCount === null && !dismissed && setup && countMatters(setup.card));
  const wasOpen = useRef(popupOpen);
  useEffect(() => {
    const closed = wasOpen.current && !popupOpen;
    wasOpen.current = popupOpen;
    if (closed) focusTarget(document, 'setup');
  }, [popupOpen]);
  // Picks beside the Setup card on How to play or Game end (#426). A count lasts only while the card's count and
  // tab are unchanged.
  const [howtoOwn, setHowtoOwn] = useState<{ n: number; against: number | null; part?: string } | null>(null);
  const [howtoExperienced, setHowtoExperienced] = useState(false);
  // The unshowable rulebook, and whether for lack of network (undefined until known). Forgotten
  // when another opens (a fresh reader may load) or the network returns.
  const [failure, setFailure] = useState<{ pdf: string; unreachable?: boolean } | null>(null);
  // Readers given that other go: a new one each, keyed by it.
  const [attempt, setAttempt] = useState(0);
  // The page an answer cites in another tab, opened and drawn unseen (warmCited).
  const [warm, setWarm] = useState<readonly { src: string; page: number }[]>([]);
  const books = game ? rulebooks(game) : [];
  const book = books.find((b) => b.part === part);
  // A box-after-box game (Hogwarts Battle) pages between it and add-ons; the setup card asks which, so no tabs.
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
      void outOfReach(pdf, () => reached(pdf, attempt)).then((unreachable) => {
        reportRulebookFailure(pdf, !unreachable);
        setFailure((f) => (f === mine ? { pdf, unreachable } : f));
      });
    },
    [reached, attempt],
  );
  // A failed rulebook retries when the network returns. While it's failed, citations open the PDF
  // (a jump would hit the note). A fresh reader takes them again.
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
  // Scroll the chosen tab clear of the faded edge, as phones hide it. Once per tab, not per render,
  // or re-renders would snap it back. scrollIntoView would also scroll the page.
  useEffect(() => {
    if (strip) scrollToChosenTab(strip);
  }, [strip, book?.pdf]);

  // Until the games query answers, show the grey header; with no answer, say so rather than "not
  // found". A saved copy that lacks the game counts as not answered yet.
  if (!game && (games.stale || games.collectionStatus === 'loading')) return <RulesFallback />;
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
  // The fresh answer may bring the rulebook a saved one lacks.
  if (!book && games.stale) return <RulesFallback />;

  // A coming game may lack a rulebook: header plus a line (redirecting would loop). Others without one have no page.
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

  // An add-on game's pager, turned to `part`: rulebooks, then rulebook-less add-ons (blankVersions).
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

  // An unknown tab goes to the game's own rulebook: the game is real.
  if (!book) return <Navigate replace to={rulebookPath(game.slug)} />;

  /**
   * The asked-on rulebook (its part, '' for the game's own), which an answer's links resolve
   * against.
   */
  const askedOn = (tab: string | undefined) => books.find((b) => (b.part ?? '') === tab)!;

  // The calculator for this tab's game, a deck's Hearts having its own; else the game's (scoreLink).
  const scorePath = scoreLink(games.cards, game.slug, book.part);
  // With no playable calculator, Scoring Rules show here, as no pad has them. A `none` or `needs-custom`
  // card's note leads.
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

  // This tab's failed rulebook: silent until the reason is known, so notes don't swap.
  const unreachable = failure?.unreachable === true;
  let failNote: ReactNode = CANT_SHOW;
  if (failure && failure.unreachable === undefined) failNote = null;
  else if (unreachable) failNote = notSaved(size);

  // File controls: in the reader's toolbar once up, else their own row while loading or failed.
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
   * A citation opens the reader at ?page=N, not a raw PDF (Android downloads; iOS shows page one).
   * `quote` rides router state, so shared links mark nothing. preventScrollReset avoids bouncing.
   * New-tab clicks stay the browser's.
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
   * After an answer, pre-warm the first page cited in another tab, as phones take seconds on
   * picture-heavy pages. Only one, so the reader's own isn't evicted (two stay open). Not once
   * failed.
   */
  const warmCited = (answer: string, tab?: string) => {
    if (failed) return;
    const other = citationsIn(answer, game, askedOn(tab)).find((c) => c.book.pdf !== book.pdf);
    setWarm(other ? [{ src: other.book.pdf, page: other.page }] : []);
  };

  // A version with its own rulebook (Cities & Knights) uses its own tutorial and setup card, never
  // the base's.
  const aloneBook = versioned && book.kind !== undefined && book.kind !== 'extension';
  const tutorial = aloneBook ? game.subgames!.find((s) => s.slug === book.part)!.yt || game.yt : game.yt;
  const setupHere = aloneBook && !partCards?.setup ? null : setup;
  // How to play (#426): the game's approved card on its own rulebook's tab. Count and New/Experienced are shared with
  // the Setup card where it exists.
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
  // A count picked beside the Setup card is forgotten once its count or tab changes, never returning.
  if (howtoOwn && (howtoOwn.against !== (setup?.players ?? null) || howtoOwn.part !== part)) setHowtoOwn(null);
  const choosePlayers = (n: number) => {
    // A game inside a deck has its one count, the table's.
    if (deckGame) return setDeckCount(n);
    if (setup?.card.counts.includes(n)) setup.choose(n);
    setHowtoOwn({ n, against: setup?.players ?? null, part });
  };
  // Game end uses the count picked on any Rule Helper tab, asking where rules differ. A deck game uses only its own
  // seats.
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
  const helperOpen = helperChoice ?? firstSetupOpen === true;
  const hasTab: Record<HelperTab, boolean> = { howto: Boolean(howtoJson), setup: Boolean(setupHere), end: gameEnd };
  // A tab picked on another rulebook part may not exist on this one: the card then opens on its first.
  const helperTab: HelperTab =
    helperTabChoice && hasTab[helperTabChoice] ? helperTabChoice : setupHere ? 'setup' : howtoJson ? 'howto' : 'end';
  // A starter the rules fix leaves nobody to pick.
  const pickable = !tableFactsOf(games.cards, game.slug, part).starter;
  const timerPath = timerPathOf(games.cards, game.slug, part);
  const firstPath = firstPathOf(games.cards, game.slug, part);
  // Tutorial sits under How to play's choices, else under the tabs. Score is a button ending Game end.
  const headerButtonCount =
    [pickable && !setupHere, timerPath, game.slug === WORD_CHECKER_GAME].filter(Boolean).length + (hasHelper ? 1 : 0);

  return (
    <RulesChatProvider isOpen={chatOpen} toggle={toggleChat}>
      <title>{`${book.name} rules · The Game Room`}</title>
      {books.length > 1 && !versioned && !deck && !group && (
        <nav
          ref={stripRef}
          // Faded past more tabs, so it reads as scrollable. A spare pixel: WebKit scrolls whole
          // pixels, so a partial one couldn't be fully shown.
          className={`rules-books mb-3.5 flex snap-x snap-proximity scroll-px-(--strip-fade) scrollbar-thin gap-2 overflow-x-auto pe-px pb-1 ${edges.start ? 'fade-start' : ''} ${edges.end ? 'fade-end' : ''} ${stripFadeClass}`}
          style={{ '--strip-fade': `${STRIP_FADE}px` } as CSSProperties}
          aria-label="Rulebooks"
          // Keyboard focus clears the faded edges; browsers leave partly visible tabs, hiding the
          // focus ring.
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
        {/* Tutorial, tools, AI assistant. Two sit side by side, top-aligned with art and title.
            Three or more: centered two columns, an odd assistant alone. */}
        <div className={`${headerActionsClass(headerButtonCount)}`}>
          {/* With a setup card, Pick a player is under its steps; only games without keep it here. */}
          {pickable && !setupHere && (
            <Link
              className={`${headerButtonClass} ${headerButtonLiveClass}`}
              to={firstPath}
              state={cameFromPage(pathname)}
            >
              <DiceIcon /> Pick a player
            </Link>
          )}
          {timerPath && (
            <Link
              className={`${headerButtonClass} ${headerButtonLiveClass}`}
              to={timerPath}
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
      {games.cardsStatus === 'failed' && (
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }} className="mb-4">
          Setup and score cards didn't load.
        </Notice>
      )}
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
                <CardPictures game={game?.slug} long>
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
                </CardPictures>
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
                    to: firstPath,
                    state: cameFromPage(pathname),
                  }}
                  onOpen={(c) =>
                    // Same jump as a chat citation: the line's page, words marked (showCited).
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
                      ? {
                          counts: ruleCounts.counts,
                          players: rulesPlayers,
                          onChoose: choosePlayers,
                          // Its eight counts share one row, a little under a tap target each.
                          lintOk:
                            game.slug === 'analyze-me'
                              ? 'tap-area: Jess 2026-12-25 kept the player buttons in one row'
                              : undefined,
                        }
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
      {/* Toolbar file controls: download (with size, so no surprise big downloads), open, Save
          for offline or its state. Omitted for an unreachable rulebook, where all would be dead. */}
      {!unreachable && (
        // Reader pages draw only near the screen, so printing would give empty boxes; this prints
        // instead.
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
          // Named like the reader, so the region exists from the start. The coverage crawl reads
          // regions before the reader's code loads.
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
