import { useParams } from 'react-router';
import { cardsOf, isNote, isPlayable, seatsOf, teamRulesOf } from '../data/gameCards';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePadPlayers } from '../hooks/usePadPlayers';
import { useScoringLines } from '../hooks/useScoringLines';
import { isDeck } from '../utils/filterGames';
import { scorePadFor, type ScorePad, HEAD_STARTS } from '../data/scoreCalculators';
import { CAMPAIGN_GAMES } from '../data/campaignSheet';
import { findGame, opensScorePad } from '../utils/subPages';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import ScorePadFrame from './ScorePadFrame';
import SevenWondersPad from './SevenWondersPad';
import TicketToRidePad from './TicketToRidePad';
import DominionPad from './DominionPad';
import TeamPad from './TeamPad';
import CampaignSheetPad from './CampaignSheetPad';
import CategoryPad from './CategoryPad';
import CalculatorNote from './CalculatorNote';
import ScoreboardPad from './ScoreboardPad';
import SheetPad from './SheetPad';
import HandsPad from './HandsPad';
import EndPad from './EndPad';
import TablePad from './TablePad';
import LivePad from './LivePad';

/** The game a pad scores, as the pads themselves know it, for a header with no answer to name it. */
const OWN_PADS: Record<Exclude<ScorePad['kind'], 'campaign' | 'pad' | 'live'>, string> = {
  'seven-wonders': '7 Wonders',
  'ticket-to-ride': 'Ticket to Ride',
  dominion: 'Dominion',
};

/** Wide enough for the pads that hold the count within their own seats. */
const CODED_SEATS = { min: 2, max: 7 };

const padName = (pad: ScorePad) => {
  if (pad.kind === 'campaign') return CAMPAIGN_GAMES[pad.game].name;
  return pad.kind === 'pad' || pad.kind === 'live' ? pad.spec.name : OWN_PADS[pad.kind];
};

/** The team and category games whose pads were once written in code (#575). */
const WAS_IN_CODE: ReadonlySet<string> = new Set([
  'taboo',
  'poetry-for-neanderthals',
  'caroling-charades',
  'analyze-me',
]);

/**
 * /score/:slug/:part?: a coded pad (data/scoreCalculators.ts), else the owner's approved calculator
 * (the game's, or a `part`'s); else not-found. Pads persist in localStorage. Coded pads need no
 * games answer.
 */
export default function ScoreCalculatorPage() {
  const { slug = '', part } = useParams<{ slug: string; part?: string }>();
  const games = useGames();
  const game = findGame(games, slug);
  const sub = game?.subgames?.find((s) => s.slug === part);
  const gameName = game?.name ?? slug;
  // A part with its own box art shows that.
  const art = sub?.img ?? game?.img;
  const pad = scorePadFor(slug, part);
  const cards = cardsOf(games.cards, slug, part);
  const stored = pad === undefined && isPlayable(cards?.calculator) ? cards.calculator : undefined;
  const note = pad === undefined && isNote(cards?.calculator) ? cards.calculator : undefined;
  // The game's own pad also seats the counts only its extension does, as its rules page does.
  const extension = part === undefined ? game?.subgames?.find((s) => s.kind === 'extension') : undefined;
  const extensionSetup = extension && games.cards?.get(`${slug}.${extension.slug}`)?.setup;
  const own = seatsOf(cards?.setup);
  const seats = extensionSetup ? { min: own.min, max: Math.max(own.max, ...extensionSetup.counts) } : own;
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
  const deckKey = sub && isDeck(game!.subgames) ? `${slug}.${part}` : undefined;
  const startCount = usePadPlayers(
    setupKey,
    pad?.kind === 'live' || pad?.kind === 'pad'
      ? pad.spec.seats
      : stored?.type === 'categories'
        ? { min: stored.minPlayers, max: stored.maxPlayers }
        : pad
          ? CODED_SEATS
          : seats,
    deckKey,
  );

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
      loading={
        (!game && (games.stale || games.collectionStatus === 'loading')) ||
        (!pad && !stored && (games.stale || games.cardsStatus === 'loading'))
      }
      padGame={padGame}
    >
      {!pad && games.cardsStatus === 'failed' && (
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }}>
          The score calculator didn't load. Check your connection and try again.
        </Notice>
      )}
      {stored?.type === 'scoreboard' && (
        <ScoreboardPad
          key={`${slug}/${part}`}
          slug={slug}
          part={part}
          rules={stored}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
        />
      )}
      {stored?.type === 'sheet' && (
        <SheetPad
          key={`${slug}/${part}`}
          slug={slug}
          part={part}
          rules={stored}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
          art={art}
        />
      )}
      {stored?.type === 'teams' && (
        <TeamPad
          key={`${slug}/${part}`}
          game={slug}
          part={part}
          saveAs={saveAs}
          rules={{ ...teamRulesOf(stored, gameName, ruleLines), secondStart: HEAD_STARTS[slug] }}
        />
      )}
      {stored?.type === 'hands' && (
        <HandsPad key={`${slug}/${part}`} slug={slug} part={part} rules={stored} ruleLines={ruleLines} />
      )}
      {stored?.type === 'categories' && (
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
      {note && <CalculatorNote game={gameName} slug={slug} calculator={note} ruleLines={ruleLines(null)} />}
      {pad?.kind === 'pad' && pad.spec.sides === 'players' && (
        <EndPad
          key={`${slug}/${part}`}
          spec={pad.spec}
          storageKey={`gameroom:score:pad:${part ? `${slug}.${part}` : slug}`}
          seats={pad.spec.seats}
          startCount={startCount}
          ruleLines={ruleLines}
          slug={slug}
          part={part}
          art={art}
        />
      )}
      {pad?.kind === 'pad' && pad.spec.sides === 'table' && (
        <TablePad
          key={slug}
          spec={pad.spec}
          storageKey={`gameroom:score:pad:${slug}`}
          ruleLines={ruleLines(null)}
          slug={slug}
          art={art}
        />
      )}
      {pad?.kind === 'live' && (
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
      {pad?.kind === 'seven-wonders' && <SevenWondersPad startCount={startCount} />}
      {pad?.kind === 'ticket-to-ride' && <TicketToRidePad startCount={startCount} />}
      {pad?.kind === 'dominion' && <DominionPad startCount={startCount} />}
      {pad?.kind === 'campaign' && <CampaignSheetPad key={pad.game} game={pad.game} />}
    </ScorePadFrame>
  );
}
