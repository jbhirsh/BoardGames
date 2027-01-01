import { useParams } from 'react-router';
import { cardsOf, isNote, isPlayable, seatsOf, teamRulesOf } from '../data/gameCards';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePadPlayers } from '../hooks/usePadPlayers';
import { useScoringLines } from '../hooks/useScoringLines';
import { scorePadFor, type ScorePad, HEAD_STARTS } from '../data/scoreCalculators';
import { CAMPAIGN_GAMES } from '../data/campaignSheet';
import { cardKeyOf, specFromScoreboard } from '../data/sheetPads';
import { isDeck } from '../utils/filterGames';
import { findGame, opensScorePad } from '../utils/subPages';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import ScorePadFrame from './ScorePadFrame';
import TeamPad from './TeamPad';
import CampaignSheetPad from './CampaignSheetPad';
import CategoryPad from './CategoryPad';
import CalculatorNote from './CalculatorNote';
import ScoreboardPad from './ScoreboardPad';
import SheetPad from './SheetPad';
import HandsPad from './HandsPad';
import AzulPad from './AzulPad';
import EndPad from './EndPad';
import TablePad from './TablePad';
import LivePad from './LivePad';
import { must } from '../../shared/must.ts';

/** The game a pad scores, as the pad itself knows it, for a header with no answer to name it. */
const padName = (pad: ScorePad) => (pad.kind === 'campaign' ? CAMPAIGN_GAMES[pad.game].name : pad.spec.name);

/** The team and category games whose pads were once written in code (#575). */
const WAS_IN_CODE: ReadonlySet<string> = new Set([
  'taboo',
  'poetry-for-neanderthals',
  'caroling-charades',
  'analyze-me',
]);

interface PadPieces {
  slug: string;
  part: string | undefined;
  startCount: ReturnType<typeof usePadPlayers>;
  ruleLines: ReturnType<typeof useScoringLines>;
}

/** The pad drawn from the game's stored score card, by the card's type. */
function CardPad({
  stored,
  slug,
  part,
  seats,
  startCount,
  ruleLines,
  saveAs,
  gameName,
}: PadPieces & {
  stored: Extract<ReturnType<typeof cardsOf>, object>['calculator'] & object;
  seats: ReturnType<typeof seatsOf>;
  saveAs: string | undefined;
  gameName: string;
}) {
  return (
    <>
      {stored.type === 'scoreboard' && (
        <ScoreboardPad
          key={`${slug}/${part}`}
          slug={slug}
          part={part}
          rules={specFromScoreboard(stored, cardKeyOf(slug, part))}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
        />
      )}
      {stored.type === 'sheet' && (
        <SheetPad
          key={`${slug}/${part}`}
          slug={slug}
          part={part}
          rules={stored}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
        />
      )}
      {stored.type === 'teams' && (
        <TeamPad
          key={`${slug}/${part}`}
          game={slug}
          part={part}
          saveAs={saveAs}
          rules={{ ...teamRulesOf(stored, gameName, ruleLines), secondStart: HEAD_STARTS[slug] }}
        />
      )}
      {stored.type === 'hands' && (
        <HandsPad key={`${slug}/${part}`} slug={slug} part={part} rules={stored} ruleLines={ruleLines} />
      )}
      {stored.type === 'categories' && (
        <CategoryPad
          key={slug}
          game={slug}
          saveAs={saveAs}
          rules={{
            name: gameName,
            minPlayers: stored.minPlayers,
            maxPlayers: stored.maxPlayers,
            categories: stored.categories,
            rules: ruleLines,
          }}
          startCount={startCount}
        />
      )}
    </>
  );
}

/** A score pad drawn by code (data/scoreCalculators.ts), by its kind. */
function CodedPad({ pad, slug, part, startCount, ruleLines }: PadPieces & { pad: ScorePad }) {
  return (
    <>
      {pad.kind === 'pad' && pad.spec.sides === 'players' && (
        <EndPad
          key={`${slug}/${part}`}
          spec={pad.spec}
          storageKey={`gameroom:score:pad:${part ? `${slug}.${part}` : slug}`}
          seats={pad.spec.seats}
          startCount={startCount}
          ruleLines={ruleLines}
          slug={slug}
          part={part}
        />
      )}
      {pad.kind === 'pad' && pad.spec.sides === 'table' && (
        <TablePad
          key={slug}
          spec={pad.spec}
          storageKey={`gameroom:score:pad:${slug}`}
          ruleLines={ruleLines(null)}
          slug={slug}
        />
      )}
      {pad.kind === 'azul' && <AzulPad key={slug} ruleLines={ruleLines} />}
      {pad.kind === 'live' && (
        <LivePad
          key={`${slug}/${part}`}
          spec={pad.spec}
          storageKey={`gameroom:score:pad:${part ? `${slug}.${part}` : slug}`}
          startCount={startCount}
          ruleLines={ruleLines}
          slug={slug}
          part={part}
        />
      )}
      {pad.kind === 'campaign' && <CampaignSheetPad key={pad.game} game={pad.game} />}
    </>
  );
}

type Games = ReturnType<typeof useGames>;

/**
 * The counts a pad seats: the setup card's. On the game's own pad, also those only its extension
 * does, as its rules page does.
 */
function useSeats(games: Games, slug: string, part: string | undefined, setup: Parameters<typeof seatsOf>[0]) {
  const game = findGame(games, slug);
  const extension = part === undefined ? game?.subgames?.find((s) => s.kind === 'extension') : undefined;
  const extensionSetup = extension && games.cards?.get(`${slug}.${extension.slug}`)?.setup;
  const own = seatsOf(setup);
  return extensionSetup ? { min: own.min, max: Math.max(own.max, ...extensionSetup.counts) } : own;
}

/** A coded pad's own counts, a category card's, else the setup card's. */
function seatsFor(
  pad: ScorePad | undefined,
  stored: { type: string; minPlayers?: number; maxPlayers?: number } | undefined,
  seats: { min: number; max: number },
) {
  if (pad?.kind === 'live' || pad?.kind === 'pad') return pad.spec.seats;
  if (stored?.type === 'categories') return { min: must(stored.minPlayers), max: must(stored.maxPlayers) };
  return seats;
}

/** Whether the page still waits for the answer that says which game this is, or which pad it has. */
function isLoading(games: Games, known: boolean, padded: boolean): boolean {
  if (!known && (games.stale || games.collectionStatus === 'loading')) return true;
  return !padded && (games.stale || games.cardsStatus === 'loading');
}

/**
 * /score/:slug/:part?: a coded pad (data/scoreCalculators.ts), else the owner's approved calculator
 * (the game's, or a `part`'s); else not-found. Pads persist in localStorage. Coded pads need no
 * games answer. `at` draws it inside the Rule Helper (#912), for that game.
 */
export default function ScoreCalculatorPage({ at }: { at?: { slug: string; part: string | undefined } }) {
  const route = useParams<{ slug: string; part?: string }>();
  const { slug = '', part } = at ?? route;
  const games = useGames();
  const game = findGame(games, slug);
  const sub = game?.subgames?.find((s) => s.slug === part);
  const gameName = game?.name ?? slug;
  const pad = scorePadFor(slug, part);
  const cards = cardsOf(games.cards, slug, part);
  const stored = pad === undefined && isPlayable(cards?.calculator) ? cards.calculator : undefined;
  const note = pad === undefined && isNote(cards?.calculator) ? cards.calculator : undefined;
  const seats = useSeats(games, slug, part, cards?.setup);
  // A team or category pad replacing a coded one keeps its game under the card's own key.
  const saveAs = WAS_IN_CODE.has(slug) ? `card:${slug}` : undefined;
  // The rules for the table's own count, which each pad knows (null: not known, so every rule shows).
  const ruleLines = useScoringLines(slug, part);
  const { admin } = useAuth();
  // Coming Soon's games aren't in the collection, so their plays aren't logged.
  const owned = games.collection.some((g) => g.slug === slug);
  const padGame = { gameId: slug, part: part ?? '', logs: admin && owned };
  // The count its rules page keeps: under the part where that has a setup card of its own.
  const setupKey = part && games.cards?.get(`${slug}.${part}`)?.setup ? `${slug}.${part}` : slug;
  const deckKey = sub && isDeck(must(game).subgames) ? `${slug}.${part}` : undefined;
  const startCount = usePadPlayers(setupKey, seatsFor(pad, stored, seats), deckKey);

  // Asked as PageFrame asks it, so a not-found page is never drawn in its frame.
  if (!opensScorePad(slug, part, games)) {
    return (
      <NotFoundPage
        title="No score calculator"
        message="There's no score calculator for that game. Pick a game from the collection to see what it has."
      />
    );
  }
  return (
    <ScorePadFrame
      name={sub?.name ?? game?.name ?? (pad ? padName(pad) : '')}
      art={game}
      loading={isLoading(games, Boolean(game), Boolean(pad ?? stored))}
      padGame={padGame}
      inline={at !== undefined}
    >
      {!pad && games.cardsStatus === 'failed' && (
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }}>
          The score calculator didn't load. Check your connection and try again.
        </Notice>
      )}
      {stored && (
        <CardPad
          stored={stored}
          slug={slug}
          part={part}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
          saveAs={saveAs}
          gameName={gameName}
        />
      )}
      {note && <CalculatorNote game={gameName} slug={slug} calculator={note} ruleLines={ruleLines(null)} />}
      {pad && <CodedPad pad={pad} slug={slug} part={part} startCount={startCount} ruleLines={ruleLines} />}
    </ScorePadFrame>
  );
}
