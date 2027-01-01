import { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { useGames } from '../context/useGames';
import { useItemFilter } from '../context/useFilter';
import { isDeck } from '../utils/filterGames';
import PlayersPopup from './PlayersPopup';
import { bookGroups, hasVersionPager } from '../utils/versions';
import { countMatters } from '../data/setupLines';
import { AuthProvider } from '../context/AuthContext';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { findGame } from '../utils/subPages';
import { rulebooks, citedPageParam } from '../utils/rulebooks';
import RulesChatProvider, { AskAiPill } from './RulesChat';
import { RuleHelperToggle } from './RuleHelper';
import { useHelperColumn } from '../hooks/useHelperColumn';
import RulebookReader from './RulebookReader';
import { usePageSetup } from '../hooks/usePageSetup';
import { useHelperPicks } from '../hooks/useHelperPicks';
import { useCampaignPicker } from '../hooks/useCampaignPicker';
import { useRulebookFile } from '../hooks/useRulebookFile';
import WordChecker from './WordChecker';
import { useKingdomTable } from '../hooks/useKingdomTable';
import { useAuth } from '../context/useAuth';
import Notice from './Notice';
import { HeaderActions, KingdomStep, RulesHeader, HelperCard, PageChat, BookTabs } from './RulesPageParts';
import { addOnPager, rulesView, showCitation } from './rulesView';
import { headerPager, standIn } from './rulesStandIn';
import { useDeckChoice, useFocusSetupOnClose, useRulesLocation, useWarmCited } from './rulesPageState';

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
  const { search, key, pathname, arrival, quote, endPage, more, asked } = useRulesLocation();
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
  const deckChoice = useDeckChoice(game, slug, part);
  const { deck, deckGame, gameCount, dismissed, closePopup } = deckChoice;
  // The Rule Helper (#624, #886) sits beside the rulebook, or docks at the bottom. Open when asked, or, in the column,
  // at first when the setup card needs a count (Catan).
  const column = useHelperColumn();
  const [helperChoice, setHelperChoice] = useState<boolean | null>(null);
  const [queuedAttempts, setQueuedAttempts] = useState<readonly string[]>([]);
  // The setup step the Kingdom pop-up was opened from, while it is open.
  const [kingdomStep, setKingdomStep] = useState<string | null>(null);
  const picker = useCampaignPicker(slug);
  const seats = deckGame ? (gameCount ?? 0) : (picker.seats ?? filterPlayers);
  const cards = usePageSetup(game, slug, part, seats, picker.shape);
  const { partCards, stored, firstSetupOpen } = cards;
  const kingdom = useKingdomTable(`${slug}${part === undefined ? '' : `.${part}`}`, cards.setup);
  const setup = picker.crew(kingdom.setup);
  const picks = useHelperPicks(setup?.players ?? null, part, asked);
  // The players pop-up opens with the page, so closing it focuses the Setup tab or the Rule Helper button.
  const popupOpen = Boolean(deckGame && gameCount === null && !dismissed && setup && countMatters(setup.card));
  useFocusSetupOnClose(popupOpen);
  const books = game ? rulebooks(game) : [];
  const book = books.find((b) => b.part === part);
  // A box-after-box game (Hogwarts Battle) pages between it and add-ons; the setup card asks which, so no tabs.
  const groups = game ? bookGroups(game) : null;
  const group = groups?.find((g) => g.books.some((b) => b.pdf === book?.pdf));
  const file = useRulebookFile(book);
  const { failed, saved } = file;
  const { warm, warmCited } = useWarmCited(game, book, failed);
  const instead = standIn({ games, game, book, books, part, deck, versioned, arrival, navigate });
  if (instead || !game || !book) return instead;

  const view = rulesView({
    games,
    game,
    book,
    part,
    stored,
    partCards,
    setup,
    versioned,
    owner: { admin, loaded },
    helper: { choice: helperChoice, asked: asked !== null, column, firstSetupOpen },
  });
  const { hasHelper, helperOpen } = view;

  const showCited = (href: string, ...quotes: readonly string[]) =>
    showCitation({ game, arrival, navigate }, href, ...quotes);
  const frame = {
    column,
    open: helperOpen,
    onOpen: () => setHelperChoice(true),
    onClose: () => setHelperChoice(false),
  };
  const askAi = () => {
    picks.setTab('ask');
    setHelperChoice(true);
  };

  return (
    <RulesChatProvider isOpen={helperOpen} toggle={askAi}>
      <title>{`${book.name} rules · The Game Room`}</title>
      {!versioned && !deck && !group && <BookTabs game={game} books={books} current={book.pdf} arrival={arrival} />}
      <RulesHeader
        game={game}
        book={book}
        view={view}
        deckGame={deckGame}
        controls={headerPager({
          game,
          groups,
          group,
          arrival,
          versioned,
          versionPager: () => addOnPager(game, book.part, arrival, navigate),
          navigate,
        })}
        actions={
          <HeaderActions
            game={game}
            view={view}
            pathname={pathname}
            wordCheckerOpen={wordCheckerOpen}
            onWordChecker={() => setWordCheckerOpen((o) => !o)}
          />
        }
      />
      {games.cardsStatus === 'failed' && (
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }} className="mb-4">
          Setup and score cards didn't load.
        </Notice>
      )}
      {/* Where the helper sits, for the page's frame (pageClass): beside it, or over its foot. */}
      {column && helperOpen && <span hidden data-beside />}
      {/* A rulebook that failed leaves a page too short to scroll its notice out from under the dock. */}
      {!column && hasHelper && <span hidden data-dock={failed ? 'short' : ''} />}
      <HelperCard
        game={game}
        book={book}
        part={part}
        group={group}
        arrival={arrival}
        cards={{ ...cards, setup }}
        view={view}
        deck={{ deckGame, gameCount, setDeckCount: deckChoice.setDeckCount }}
        picks={picks}
        picker={picker}
        queued={queuedAttempts}
        onQueued={(id) => setQueuedAttempts((was) => [...was, id])}
        failed={failed}
        onKingdom={(step, preset) => {
          kingdom.open(preset);
          setKingdomStep(step);
        }}
        frame={frame}
        ask={
          <PageChat
            game={game}
            book={book}
            books={books}
            arrival={arrival}
            failed={failed}
            saved={saved}
            onCite={showCited}
            onAnswer={warmCited}
            onAway={column ? undefined : frame.onClose}
          />
        }
      />
      {/* The floating button, beside the column, and where there is no dock of tabs to hold Ask AI. */}
      {(column || !hasHelper) && <AskAiPill />}
      {wordCheckerOpen && <WordChecker />}
      {popupOpen && deckGame && setup && (
        <PlayersPopup
          counts={Array.from({ length: deckGame.max - deckGame.min + 1 }, (_, i) => deckGame.min + i)}
          players={gameCount}
          onSave={(n) => {
            deckChoice.setDeckCount(n);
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
        more={more}
        warm={warm}
        toggle={
          column && hasHelper ? (
            <RuleHelperToggle open={helperOpen} onClick={() => setHelperChoice(!helperOpen)} />
          ) : undefined
        }
      />
      {kingdomStep !== null && (
        <KingdomStep
          expansion={part === 'intrigue'}
          step={kingdomStep}
          setup={setup}
          title={kingdom.title}
          picked={kingdom.picked}
          onChange={kingdom.set}
          onClose={() => setKingdomStep(null)}
        />
      )}
    </RulesChatProvider>
  );
}
