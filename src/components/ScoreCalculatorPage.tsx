import { useParams } from 'react-router';
import { cardBooks } from '../utils/rulebooks';
import { cardsOf, isNote, isPlayable, ruleLinesOf, seatsOf, teamRulesOf } from '../data/gameCards';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePadPlayers } from '../hooks/usePadPlayers';
import { scorePadFor, type ScorePad } from '../data/scoreCalculators';
import { CAMPAIGN_GAMES } from '../data/campaignSheet';
import { findGame, opensScorePad } from '../utils/subPages';
import NotFoundPage from './NotFoundPage';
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

/** The game a pad scores, as the pads themselves know it, for a header with no answer to name it. */
const OWN_PADS: Record<Exclude<ScorePad['kind'], 'campaign'>, string> = {
  'seven-wonders': '7 Wonders',
  'ticket-to-ride': 'Ticket to Ride',
  dominion: 'Dominion',
};

const padName = (pad: ScorePad) => (pad.kind === 'campaign' ? CAMPAIGN_GAMES[pad.game].name : OWN_PADS[pad.kind]);

/** The team and category games whose pads were once written in code (#575). */
const WAS_IN_CODE: ReadonlySet<string> = new Set([
  'taboo',
  'poetry-for-neanderthals',
  'caroling-charades',
  'analyze-me',
]);

/**
 * /score/:slug/:part?: the score pad written in code for a game
 * (data/scoreCalculators.ts), else the Score Calculator the owner approved for
 * the game, or (`part`) for a game inside one, a deck's Hearts at
 * /score/card-deck/hearts (data/gameCards.ts: a scoreboard, a score sheet,
 * teams, hands or categories, or the note of a game with none,
 * CalculatorNote); anything else gets the not-found page. Each pad sits in
 * the same frame (ScorePadFrame: the header, the screen kept on) and keeps
 * the game in progress in localStorage, so it survives a reload. The pads in
 * code:
 *   - 7 Wonders, Ticket to Ride and Dominion are scored a player at a time,
 *     the phone passed round the table, then Results, a sheet like the
 *     printed pad (PlayerScorePad).
 *   - Dungeon Crawler Carl keeps the party's campaign sheet from session to
 *     session (CampaignSheetPad).
 *
 * A pad in code works with no games query answer at all: only its header
 * waits for the game (its name and box art), grey while the answer is out,
 * and named from the pad itself if none comes. One from an approved card
 * needs the answer, which carries the cards.
 *
 * For the owner, a collection game's pad saves its result to her play log
 * (#627): the page gives the frame the pad's game, which WinBanner's line
 * reads, marked as logging once the session (asked only in a browser that
 * was hers, main.tsx) says she's signed in and the answer has the game in
 * the collection. Coming Soon's games aren't logged.
 */
export default function ScoreCalculatorPage() {
  const { slug = '', part } = useParams<{ slug: string; part?: string }>();
  const games = useGames();
  const game = findGame(games, slug);
  const sub = game?.subgames?.find((s) => s.slug === part);
  const gameName = game?.name ?? slug;
  const pad = scorePadFor(slug, part);
  const cards = cardsOf(games.cards, slug, part);
  const stored = pad === undefined && isPlayable(cards?.calculator) ? cards.calculator : undefined;
  const note = pad === undefined && isNote(cards?.calculator) ? cards.calculator : undefined;
  const seats = seatsOf(cards?.setup);
  // A team or category pad that replaced one written in code keeps its game under the card's own key, as it has since.
  const saveAs = WAS_IN_CODE.has(slug) ? `card:${slug}` : undefined;
  const books = game && cardBooks(game, games.cards?.get(`${slug}.${part}`)?.scoring ? part : undefined);
  // The rules for the table's own count, which each pad knows (null: not known, so every rule shows).
  const scoring = cards?.scoring;
  const ruleLines = (players: number | null) => (scoring ? ruleLinesOf(scoring, players, books) : []);
  const { admin } = useAuth();
  const owned = games.collection.some((g) => g.slug === slug);
  const padGame = { gameId: slug, part: part ?? '', logs: admin && owned };
  const startCount = usePadPlayers(
    slug,
    stored?.type === 'categories' ? { min: stored.minPlayers, max: stored.maxPlayers } : seats,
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
      loading={!game && games.collectionStatus === 'loading'}
      padGame={padGame}
    >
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
        <SheetPad key={`${slug}/${part}`} slug={slug} part={part} rules={stored} seats={seats} ruleLines={ruleLines} />
      )}
      {stored?.type === 'teams' && (
        <TeamPad
          key={`${slug}/${part}`}
          game={slug}
          part={part}
          saveAs={saveAs}
          rules={teamRulesOf(stored, gameName, ruleLines)}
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
      {pad?.kind === 'seven-wonders' && <SevenWondersPad />}
      {pad?.kind === 'ticket-to-ride' && <TicketToRidePad />}
      {pad?.kind === 'dominion' && <DominionPad />}
      {pad?.kind === 'campaign' && <CampaignSheetPad key={pad.game} game={pad.game} />}
    </ScorePadFrame>
  );
}
