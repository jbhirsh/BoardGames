import { Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router';
import type { useHelperPicks } from '../hooks/useHelperPicks';
import type { usePageSetup } from '../hooks/usePageSetup';
import type { useSetupCard } from '../hooks/useSetupCard';
import { hasTopics, howtoLinesOf, ruleCountsOf, ruleLinesOf, seatsOfGame, type cardsOf } from '../data/gameCards';
import { countMatters } from '../data/setupLines';
import { FIRST_GAME } from '../utils/kingdomCards';
import { cameFromPage } from '../utils/fromList';
import { cardBooks, rulebookPath, type Rulebook } from '../utils/rulebooks';
import type { bookGroups } from '../utils/versions';
import { ytURL } from '../utils/urls';
import type { Game, SubGame } from '../data/types';
import RuleHelper, { type HelperTab } from './RuleHelper';
import RulebookChanges from './RulebookChanges';
import CalculatorNote from './CalculatorNote';
import GameEnd from './GameEnd';
import HowToPlay from './HowToPlay';
import CardPictures from './CardPictures';
import CampaignLoading from './CampaignLoading';
import SetupCard from './SetupCard';
import HogwartsCampaign from './LazyCampaign';
import ReturnButton from './ReturnButton';
import { must } from '../../shared/must.ts';

/** The step of Dominion's setup card that names the rulebook's first-game cards, by the card's key. */
const FIRST_GAME_STEPS: Readonly<Record<string, string | undefined>> = { dominion: 'first-game' };

/** The step on each Dominion setup card that the Kingdom pop-up is opened from, by the card's key. */
const KINGDOM_STEPS: Readonly<Record<string, string | undefined>> = {
  dominion: 'kingdom',
  'dominion.intrigue': 'randomizers',
};

/** Every link on the page that goes to `href`. A page's lines can share one. */
const linksTo = (href: string | null) =>
  [...document.querySelectorAll('a')].filter((a) => a.getAttribute('href') === href);

/** A tapped page ref: the scroll, the rulebooks it was in and opens, and which link it was. */
type TappedAt = { y: number; part?: string; to?: string; href: string | null; nth: number };

/** Scrolls back to where a page ref was tapped, and hands the ref the focus the arrow had. */
function goBack({ y, href, nth }: TappedAt) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: y, behavior: reduced ? 'instant' : 'smooth' });
  linksTo(href)[nth]?.focus({ preventScroll: true });
}

/** The Rule Helper card: How to play, Setup and Game end for the open rulebook (#624), and the owner's Campaign. */
export default function RulesHelper({
  game,
  book,
  part,
  group,
  arrival,
  cards: { partCards, stored, setup },
  setupHere,
  deck: { deckGame, gameCount, setDeckCount },
  end: { noPoints, calculatorNote, scorePath, gameEnd },
  picks,
  campaign,
  campaignPlays,
  tutorial,
  firstPath,
  failed,
  onKingdom,
}: {
  game: Game;
  book: Rulebook;
  part: string | undefined;
  /** The box this book belongs to, where the setup card asks which. */
  group: NonNullable<ReturnType<typeof bookGroups>>[number] | undefined;
  arrival: object | undefined;
  cards: ReturnType<typeof usePageSetup>;
  setupHere: ReturnType<typeof useSetupCard>;
  deck: { deckGame: SubGame | undefined; gameCount: number | null; setDeckCount: (n: number) => void };
  end: {
    noPoints: string | undefined;
    calculatorNote: Extract<NonNullable<ReturnType<typeof cardsOf>>['calculator'], { type: unknown }> | undefined;
    scorePath: string | null;
    gameEnd: boolean;
  };
  picks: ReturnType<typeof useHelperPicks>;
  /** The owner's Campaign tab: held while the session loads, then ready. Null for others and other games. */
  campaign: 'loading' | 'ready' | null;
  /** The attempts saved since the page opened, kept while the tab is away. */
  campaignPlays: { queued: readonly string[]; onQueued: (id: string) => void };
  tutorial: string | undefined;
  firstPath: string;
  /** The rulebook can't be shown, so lines don't jump into it. */
  failed: boolean;
  /** Opens the Kingdom pop-up from a setup step, after using the first game's cards if asked. */
  onKingdom: (step: string, preset?: readonly string[]) => void;
}) {
  const navigate = useNavigate();
  // Kept until the return arrow is used.
  const [from, setFrom] = useState<TappedAt | null>(null);
  const tapped = useRef<HTMLAnchorElement | null>(null);
  // Set while the arrow waits for its rulebook to be open again.
  const returning = useRef<typeof from>(null);
  // Another rulebook opened by hand leaves nowhere to go back to.
  if (from && from.to !== part && from.part !== part) setFrom(null);
  useEffect(() => {
    if (!returning.current || returning.current.part !== part) return;
    goBack(returning.current);
    returning.current = null;
  }, [part]);
  const { pathname }: Location<unknown> = useLocation();
  const booksOf = (own: unknown) => cardBooks(game, own ? part : undefined);
  const sub = game.subgames?.find((s) => s.slug === part);
  const cardKey = `${game.slug}${part === undefined ? '' : `.${part}`}`;
  const howtoJson = book.part === undefined ? stored?.howto : undefined;
  // House rules head How to play, and are all of it where the rulebook has no card.
  const hasHowto = Boolean(howtoJson || game.houseRules);
  const { own } = picks;
  const howtoPlayers = own && own.against === (setup?.players ?? null) ? own.n : (setup?.players ?? null);
  const howtoHasLevels = setup?.hasLevels || howtoJson?.lines.some((l) => l.level !== null) === true;
  const howtoExperiencedNow = setup?.hasLevels ? setup.experienced : picks.experienced;
  const howtoCounts = howtoJson?.lines.some((l) => l.counts !== null)
    ? [...new Set([...(setup?.card.counts ?? []), ...howtoJson.lines.flatMap((l) => l.counts ?? [])])].sort(
        (x, y) => x - y,
      )
    : null;
  const choosePlayers = (n: number) => {
    // A game inside a deck has its one count, the table's.
    if (deckGame) return setDeckCount(n);
    if (setup?.card.counts.includes(n)) setup.choose(n);
    picks.setOwn({ n, against: setup?.players ?? null, part });
  };
  // Game end uses the count picked on any Rule Helper tab, asking where rules differ. A deck game uses only its own
  // seats.
  const ruleCounts = stored?.scoring
    ? ruleCountsOf(stored.scoring, setup?.card.counts ?? seatsOfGame(sub ?? game), deckGame)
    : null;
  // A setup card whose lines are the same at every count stands at its first one, which nobody picked.
  const cardPlayers = own ? howtoPlayers : setup && countMatters(setup.card) ? setup.players : null;
  const rulesPlayers = deckGame ? gameCount : cardPlayers;
  const rulesHere = stored?.scoring ? ruleLinesOf(stored.scoring, rulesPlayers, booksOf(partCards?.scoring)) : [];
  const hasTab: Record<HelperTab, boolean> = {
    howto: hasHowto,
    setup: Boolean(setupHere),
    end: gameEnd,
    campaign: campaign !== null,
  };
  // A tab picked on another rulebook part may not exist on this one: the card then opens on its first.
  const helperTab: HelperTab =
    picks.tab && hasTab[picks.tab]
      ? picks.tab
      : setupHere
        ? 'setup'
        : hasHowto
          ? 'howto'
          : gameEnd
            ? 'end'
            : 'campaign';
  // Same jump as a chat citation: the line's page, words marked. ReturnButton goes back to where it was tapped.
  const openCited = (c: { part?: string; page: number; quote?: string; endPage?: number }) => {
    const link = tapped.current;
    const href = link?.getAttribute('href') ?? null;
    setFrom({ y: window.scrollY, part, to: c.part, href, nth: linksTo(href).findIndex((a) => a === link) });
    void navigate(rulebookPath(game.slug, c.part, c.page), {
      replace: true,
      state: { ...arrival, quote: c.quote, endPage: c.endPage },
      preventScrollReset: true,
    });
  };

  return (
    <div
      className="contents"
      onClickCapture={(e) => {
        tapped.current = (e.target as Element).closest('a');
      }}
    >
      {from && from.to === part && (
        <ReturnButton
          onReturn={() => {
            setFrom(null);
            if (from.part === part) return goBack(from);
            returning.current = from;
            void navigate(rulebookPath(game.slug, from.part), {
              replace: true,
              state: arrival,
              preventScrollReset: true,
            });
          }}
        />
      )}
      <RuleHelper
        tutorial={tutorial && !howtoJson && helperTab !== 'campaign' ? ytURL(tutorial) : undefined}
        setupDone={setupHere?.done}
        note={book.changes && <RulebookChanges key={book.pdf} changes={book.changes} />}
        tab={helperTab}
        onTab={picks.setTab}
        tabs={{
          howto: hasHowto && (
            <CardPictures game={game.slug} long>
              <HowToPlay
                // The house rules start open alone, and closed once the card is here.
                key={howtoJson ? 'card' : 'house'}
                house={game.houseRules}
                lines={howtoJson ? howtoLinesOf(howtoJson, howtoPlayers, howtoExperiencedNow, cardBooks(game)) : []}
                topics={howtoJson && hasTopics(howtoJson)}
                counts={howtoCounts}
                players={howtoPlayers}
                onPlayers={choosePlayers}
                tutorial={tutorial && howtoJson ? ytURL(tutorial) : undefined}
                levels={
                  howtoJson && howtoHasLevels
                    ? {
                        experienced: howtoExperiencedNow,
                        onChange: setup?.hasLevels ? setup.setExperienced : picks.setExperienced,
                      }
                    : undefined
                }
                pdf={book.pdf}
                label={book.label}
                readerFailed={failed}
                onOpen={(c) => openCited({ ...c, part: book.part })}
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
              onNext={howtoJson ? () => picks.setTab('howto') : undefined}
              chooseCards={{
                lineId: KINGDOM_STEPS[cardKey],
                onOpen: () => onKingdom(must(KINGDOM_STEPS[cardKey])),
              }}
              firstGame={{
                lineId: FIRST_GAME_STEPS[cardKey],
                onUse: () => onKingdom(must(FIRST_GAME_STEPS[cardKey]), FIRST_GAME),
              }}
              whoStarts={{
                to: firstPath,
                state: cameFromPage(pathname),
              }}
              onOpen={openCited}
            />
          ),
          campaign: campaign !== null && (
            <Suspense fallback={<CampaignLoading />}>
              {campaign === 'ready' ? <HogwartsCampaign game={game} {...campaignPlays} /> : <CampaignLoading />}
            </Suspense>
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
              // A rule line with no part of its own cites the book on screen; a setup step, the game's.
              onOpen={(c) => openCited({ ...c, part: c.part ?? book.part })}
            />
          ),
        }}
      />
    </div>
  );
}
