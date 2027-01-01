import { Suspense, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router';
import type { useHelperPicks } from '../hooks/useHelperPicks';
import type { usePageSetup } from '../hooks/usePageSetup';
import type { useSetupCard } from '../hooks/useSetupCard';
import type { cardsOf } from '../data/gameCards';
import { rulebookPath, type Rulebook } from '../utils/rulebooks';
import type { bookGroups } from '../utils/versions';
import { ytURL } from '../utils/urls';
import type { Game, SubGame } from '../data/types';
import { useHelperTimer } from '../context/helperTimerValue';
import RuleHelper from './RuleHelper';
import DccPicker from './DccPicker';
import HogwartsPicker from './HogwartsPicker';
import { FloorResult, GameResult } from './CampaignResult';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { DCC } from '../utils/campaignPicker';
import { gameOfPart, partOfGame } from '../utils/campaignGames';
import TimerTab from './TimerTab';
import type { FrameProps } from './HelperFrame';
import RulebookChanges from './RulebookChanges';
import CampaignLoading from './CampaignLoading';
import HogwartsCampaign from './LazyCampaign';
import ReturnButton from './ReturnButton';
import { useReturnToRef } from '../hooks/useReturnToRef';
import { endView, helperTabOf, howtoView } from './rulesHelperState';
import { EndTab, HowtoTab, SetupTab } from './RulesHelperTabs';
import type { PageCite } from '../utils/pageCites';

/**
 * The Rule Helper for the open rulebook (#624): How to play, Setup, Timer and Game end.
 * Also the owner's Campaign, and Ask AI.
 */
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
  picker,
  campaign,
  campaignPlays,
  tutorial,
  firstPath,
  failed,
  onKingdom,
  frame,
  ask,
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
  picker: CampaignPickerState;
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
  /** Where the helper sits, and whether it is open. */
  frame: FrameProps;
  /** The Ask AI tab's chat. */
  ask: ReactNode;
}) {
  const navigate = useNavigate();
  const timed = useHelperTimer() !== null;
  const { pathname }: Location<unknown> = useLocation();
  // The campaign game or floor just won for the first time, while its picker plays it.
  const [win, setWin] = useState<number | null>(null);
  const cardKey = `${game.slug}${part === undefined ? '' : `.${part}`}`;
  const howtoJson = book.part === undefined ? stored?.howto : undefined;
  // House rules head How to play, and are all of it where the rulebook has no card.
  const hasHowto = Boolean(howtoJson || game.houseRules);
  const howto = howtoView(setup, howtoJson, picks);
  const choosePlayers = (n: number) => {
    // A game inside a deck has its one count, the table's.
    if (deckGame) return setDeckCount(n);
    if (setup?.card.counts.includes(n)) setup.choose(n);
    picks.setOwn({ n, against: setup?.players ?? null, part });
  };
  const end = endView({
    game,
    part,
    stored,
    scoringBook: partCards?.scoring,
    setup,
    deckGame,
    gameCount,
    picks,
    howtoPlayers: howto.players,
  });
  const helperTab = helperTabOf(picks.tab, {
    howto: hasHowto,
    setup: Boolean(setupHere),
    timer: timed,
    end: gameEnd,
    campaign: campaign !== null,
    ask: true,
  });
  const back = useReturnToRef(part, (to) => {
    void navigate(rulebookPath(game.slug, to), { replace: true, state: arrival, preventScrollReset: true });
  });
  // Same jump as a chat citation: the line's page, words marked. ReturnButton goes back to where it was tapped.
  const openCited = (c: PageCite) => {
    back.remember(c.part);
    // The dock steps out of the way so the page shows.
    if (!frame.column) frame.onClose();
    void navigate(rulebookPath(game.slug, c.part, c.page), {
      replace: true,
      state: { ...arrival, quote: c.quote, endPage: c.endPage, more: c.more },
      preventScrollReset: true,
    });
  };

  const chapter = game.slug === CAMPAIGN_GAME ? gameOfPart(part) : null;
  const goToGame = (n: number) =>
    void navigate(rulebookPath(game.slug, partOfGame(n)), {
      replace: true,
      state: arrival,
      preventScrollReset: true,
    });

  const { onReturn } = back;
  // The dock closed to show the page, so the arrow opens it again, to show the ref.
  const returnToRef =
    onReturn &&
    (() => {
      if (!frame.column) frame.onOpen();
      onReturn();
    });

  return (
    <div className="contents" onClickCapture={back.capture}>
      {returnToRef && <ReturnButton onReturn={returnToRef} />}
      <RuleHelper
        {...frame}
        tutorial={
          tutorial && !howtoJson && helperTab !== 'campaign' && helperTab !== 'ask' ? ytURL(tutorial) : undefined
        }
        setupDone={setupHere?.done}
        note={
          <>
            {/* The Campaign tab has its own castle. */}
            {game.slug === DCC && (
              <DccPicker picker={picker} win={win} onPlayers={choosePlayers} onWinShown={() => setWin(null)} />
            )}
            {chapter !== null && helperTab !== 'campaign' && (
              <HogwartsPicker
                picker={picker}
                game={chapter}
                onGame={goToGame}
                onPlayers={choosePlayers}
                onTries={() => picks.setTab('campaign')}
                win={win}
                onWinShown={() => setWin(null)}
              />
            )}
            {book.changes && <RulebookChanges key={book.pdf} changes={book.changes} />}
          </>
        }
        tab={helperTab}
        onTab={picks.setTab}
        tabs={{
          ask,
          howto: hasHowto && (
            <HowtoTab
              game={game}
              book={book}
              howto={howtoJson}
              view={howto}
              setup={setup}
              tutorial={tutorial}
              failed={failed}
              onPlayers={choosePlayers}
              onExperienced={picks.setExperienced}
              onOpen={openCited}
            />
          ),
          setup: setupHere && (
            <SetupTab
              game={game}
              book={book}
              cardKey={cardKey}
              group={group}
              setup={setupHere}
              deck={{ deckGame, gameCount, setDeckCount }}
              firstPath={firstPath}
              pathname={pathname}
              failed={failed}
              hasHowto={Boolean(howtoJson)}
              onHowto={() => picks.setTab('howto')}
              onBook={(to) => void navigate(rulebookPath(game.slug, to), { replace: true, state: arrival })}
              onKingdom={onKingdom}
              onOpen={openCited}
            />
          ),
          campaign: campaign !== null && (
            <Suspense fallback={<CampaignLoading />}>
              {campaign === 'ready' ? <HogwartsCampaign game={game} {...campaignPlays} /> : <CampaignLoading />}
            </Suspense>
          ),
          timer: timed && <TimerTab />,
          end: gameEnd && (
            <EndTab
              game={game}
              book={book}
              view={end}
              noPoints={noPoints}
              calculatorNote={calculatorNote}
              scorePath={scorePath}
              pathname={pathname}
              failed={failed}
              onPlayers={choosePlayers}
              onOpen={openCited}
              result={
                <>
                  {game.slug === DCC && picker.mode === 'campaign' && <FloorResult picker={picker} onWin={setWin} />}
                  {chapter !== null && (
                    <GameResult
                      game={game}
                      chapter={chapter}
                      onQueued={campaignPlays.onQueued}
                      onGame={goToGame}
                      onWin={setWin}
                    />
                  )}
                </>
              }
            />
          ),
        }}
      />
    </div>
  );
}
