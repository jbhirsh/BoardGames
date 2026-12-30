import { useEffect, useRef, useState } from 'react';
import { useParams, useLocation, useNavigate, Link, Navigate } from 'react-router';
import { useGames } from '../context/useGames';
import { useItemFilter } from '../context/useFilter';
import { focusTarget } from '../client/focus';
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
import { tableFactsOf, timerPathOf, firstPathOf, isNote } from '../data/gameCards';
import { AuthProvider } from '../context/AuthContext';
import { useAuth } from '../context/useAuth';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { findGame, scoreLink } from '../utils/subPages';
import { rulebooks, rulebookPath, chatParts, chatScope, citedPageParam, starterQuestions } from '../utils/rulebooks';
import { citationsIn, citedPage, linkCitations, mentionedRulebooks } from '../utils/citations';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { ClockIcon, DiceIcon } from './TimerIcons';
import RulesChatProvider, { AskAiPill, RulesChatPanel } from './RulesChat';
import { RuleHelperToggle } from './RuleHelper';
import RulesHelper from './RulesHelper';
import RulePieces from './RulePieces';
import RulebookReader from './RulebookReader';
import RulebookTabs from './RulebookTabs';
import { usePageSetup } from '../hooks/usePageSetup';
import { useHelperPicks } from '../hooks/useHelperPicks';
import { useRulebookFile } from '../hooks/useRulebookFile';
import WordChecker from './WordChecker';
import KingdomSheet from './KingdomSheet';
import { KINGDOM_SIZE, pickedIn, setsFor } from '../utils/kingdomCards';
import { useKingdomPicks } from '../hooks/useKingdomPicks';
import Notice from './Notice';
import NotFoundPage from './NotFoundPage';
import { RulesFallback } from './RouteFallback';
import PageHeader from './PageHeader';
import { backToPage, cameFromList, cameFromPage, FROM_LIST } from '../utils/fromList';
import { headerActionsClass, headerButtonClass, headerButtonLiveClass } from './sharedClasses';
import { must, present } from '../../shared/must.ts';

/** The page, kept per game, so another game's page starts its choices afresh. */
export default function RulesPage() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  // A deck's games are pages of their own (each with its own count and setup), the deck's overview another.
  const deck = isDeck(findGame(useGames(), slug)?.subgames);
  const page = <RulesPageFor key={deck ? `${slug}/${part ?? ''}` : slug} />;
  // Only Hogwarts Battle holds the owner's campaign. So it alone asks who she is, and only in her browser.
  return slug === CAMPAIGN_GAME ? <AuthProvider remembered>{page}</AuthProvider> : page;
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
  const location = useLocation();
  const { search, key, pathname } = location;
  const state: unknown = location.state;
  // A tool's page the rules were opened from (backTo) is kept across the tabs too, so Back still lands there.
  const backTo = backToPage(state);
  const arrival = cameFromList(state) ? FROM_LIST : backTo === undefined ? undefined : cameFromPage(backTo);
  const quote = (state as { quote?: unknown } | null)?.quote;
  const endPage = (state as { endPage?: unknown } | null)?.endPage;
  // Set by the campaign's old address (CampaignRedirect): the Rule Helper opens on that tab.
  const [asked] = useState(() => (state as { helper?: unknown } | null)?.helper === 'campaign');
  const { admin, loaded } = useAuth();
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
  const deckGame = deck ? must(game.subgames).find((s) => s.slug === part) : undefined;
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
  const [queuedAttempts, setQueuedAttempts] = useState<readonly string[]>([]);
  // The setup step the Kingdom pop-up was opened from, while it is open.
  const [kingdomStep, setKingdomStep] = useState<string | null>(null);
  const [kingdomPicked, setKingdomPicked] = useKingdomPicks();
  const cards = usePageSetup(game, slug, part, deckGame ? (gameCount ?? 0) : filterPlayers);
  const { partCards, stored, setup, firstSetupOpen } = cards;
  const picks = useHelperPicks(setup?.players ?? null, part, asked ? 'campaign' : null);
  // The players pop-up opens with the page, so closing it focuses the Rule Helper button.
  const popupOpen = Boolean(deckGame && gameCount === null && !dismissed && setup && countMatters(setup.card));
  const wasOpen = useRef(popupOpen);
  useEffect(() => {
    const closed = wasOpen.current && !popupOpen;
    wasOpen.current = popupOpen;
    if (closed) focusTarget(document, 'setup');
  }, [popupOpen]);
  // The page an answer cites in another tab, opened and drawn unseen (warmCited).
  const [warm, setWarm] = useState<readonly { src: string; page: number }[]>([]);
  const books = game ? rulebooks(game) : [];
  const book = books.find((b) => b.part === part);
  // A box-after-box game (Hogwarts Battle) pages between it and add-ons; the setup card asks which, so no tabs.
  const groups = game ? bookGroups(game) : null;
  const group = groups?.find((g) => g.books.some((b) => b.pdf === book?.pdf));
  const file = useRulebookFile(book);
  const { failed, saved } = file;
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
      name: must(pages[0]).label,
      fitting: pages.slice(1).map((p) => ({ name: p.label })),
      pages: pages.length,
      at: pages.findIndex((p) => p.part === at),
      go: (to) =>
        void navigate(rulebookPath(game.slug, must(pages[(to + pages.length) % pages.length]).part), {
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
  const askedOn = (tab: string | undefined) => must(books.find((b) => (b.part ?? '') === tab));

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

  /**
   * A citation opens the reader at ?page=N, not a raw PDF (Android downloads; iOS shows page one).
   * `quote` rides router state, so shared links mark nothing. preventScrollReset avoids bouncing.
   * New-tab clicks stay the browser's.
   */
  const showCited = (href: string, quote: string) => {
    const cited = present(citedPage(href, game));
    void navigate(rulebookPath(game.slug, cited.book.part, cited.page), {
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
  const tutorial = aloneBook ? must(must(game.subgames).find((s) => s.slug === book.part)).yt || game.yt : game.yt;
  const setupHere = aloneBook && !partCards?.setup ? null : setup;
  const howtoJson = book.part === undefined ? stored?.howto : undefined;
  const toggleChat = () => setChatOpen(!chatOpen);
  const gameEnd =
    (stored?.scoring?.rules.length ?? 0) > 0 ||
    noPoints !== undefined ||
    calculatorNote?.type === 'needs-custom' ||
    scorePath !== null;
  // The owner's alone. Its tab's place is held while the session is asked, which only her browser does.
  const campaign = game.slug === CAMPAIGN_GAME && (admin || !loaded);
  const hasHelper = Boolean(howtoJson || setupHere || gameEnd || game.houseRules || campaign);
  const helperOpen = helperChoice ?? (asked || firstSetupOpen === true);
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
        <RulebookTabs slug={game.slug} books={books} current={book.pdf} arrival={arrival} />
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
                name: must(groups[0]).name,
                fitting: groups.slice(1).map((g) => ({ name: g.name })),
                pages: groups.length,
                at: groups.indexOf(group),
                go: (to) =>
                  void navigate(
                    rulebookPath(game.slug, must(must(groups[(to + groups.length) % groups.length]).books[0]).part),
                    {
                      replace: true,
                      state: arrival,
                    },
                  ),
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
          <RulePieces slug={game.slug} part={part}>
            <RulesHelper
              game={game}
              book={book}
              part={part}
              group={group}
              arrival={arrival}
              cards={cards}
              setupHere={setupHere}
              deck={{ deckGame, gameCount, setDeckCount }}
              end={{ noPoints, calculatorNote, scorePath, gameEnd }}
              picks={picks}
              campaign={campaign ? (admin ? 'ready' : 'loading') : null}
              campaignPlays={{
                queued: queuedAttempts,
                onQueued: (id) => setQueuedAttempts((was) => [...was, id]),
              }}
              tutorial={tutorial}
              firstPath={firstPath}
              failed={failed}
              onKingdom={(step, preset) => {
                if (preset) setKingdomPicked([...preset]);
                setKingdomStep(step);
              }}
            />
          </RulePieces>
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
      <RulebookReader
        book={book}
        file={file}
        place={books.length > 1 ? book.label : undefined}
        citedAt={citedAt}
        jumpKey={key}
        quote={quote}
        endPage={endPage}
        warm={warm}
      />
      {kingdomStep !== null && (
        <KingdomSheet
          expansion={part === 'intrigue'}
          picked={kingdomPicked}
          onChange={setKingdomPicked}
          onClose={() => {
            setKingdomStep(null);
            // Ten cards chosen: the step it was opened from is done.
            if (
              !present(setup).ticked.has(kingdomStep) &&
              pickedIn(kingdomPicked, setsFor(part === 'intrigue')) === KINGDOM_SIZE
            )
              present(setup).tick(kingdomStep);
          }}
        />
      )}
    </RulesChatProvider>
  );
}
