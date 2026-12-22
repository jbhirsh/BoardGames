import { useParams } from 'react-router';
import { cardBooks } from '../utils/rulebooks';
import { cardsOf, isNote, isPlayable, ruleLinesOf, seatsOf, teamRulesOf } from '../data/gameCards';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePadPlayers } from '../hooks/usePadPlayers';
import {
  CARD_GAMES,
  CATEGORY_GAMES,
  TEAM_GAMES,
  TOKEN_GAMES,
  scorePadFor,
  type ScorePad,
} from '../data/scoreCalculators';
import { CAMPAIGN_GAMES } from '../data/campaignSheet';
import { findGame, opensScorePad } from '../utils/subPages';
import NotFoundPage from './NotFoundPage';
import ScorePadFrame from './ScorePadFrame';
import SevenWondersPad from './SevenWondersPad';
import TicketToRidePad from './TicketToRidePad';
import DominionPad from './DominionPad';
import RoundScorePad from './RoundScorePad';
import TeamPad from './TeamPad';
import TokenPad from './TokenPad';
import CampaignSheetPad from './CampaignSheetPad';
import CategoryPad from './CategoryPad';
import CalculatorNote from './CalculatorNote';
import ScoreboardPad from './ScoreboardPad';
import SheetPad from './SheetPad';
import HandsPad from './HandsPad';

/** The game a pad scores, as the pads themselves know it, for a header with no answer to name it. */
const OWN_PADS: Record<Exclude<ScorePad['kind'], 'rounds' | 'tokens' | 'teams' | 'categories' | 'campaign'>, string> = {
  'seven-wonders': '7 Wonders',
  'ticket-to-ride': 'Ticket to Ride',
  dominion: 'Dominion',
};
const padName = (pad: ScorePad) =>
  pad.kind === 'rounds'
    ? CARD_GAMES[pad.game].name
    : pad.kind === 'tokens'
      ? TOKEN_GAMES[pad.game].name
      : pad.kind === 'teams'
        ? TEAM_GAMES[pad.game].name
        : pad.kind === 'categories'
          ? CATEGORY_GAMES[pad.game].name
          : pad.kind === 'campaign'
            ? CAMPAIGN_GAMES[pad.game].name
            : OWN_PADS[pad.kind];

/**
 * /score/:slug/:part?: the score pad for a game in data/scoreCalculators.ts,
 * or (`part`) for a game inside one, a deck's Hearts at
 * /score/card-deck/hearts; else the Score Calculator the owner approved for
 * the game (data/gameCards.ts: a scoreboard, a score sheet or teams, or the
 * note of a game with none, CalculatorNote); anything else gets the
 * not-found page. Each pad
 * sits in the same frame (ScorePadFrame: the header, the screen kept on)
 * and keeps the game in progress in localStorage, so it survives a reload.
 * The pads:
 *   - 7 Wonders, Ticket to Ride and Dominion are scored a player at a time,
 *     the phone passed round the table, then Results, a sheet like the
 *     printed pad (PlayerScorePad).
 *   - The card games run round by round, every player's score in one table
 *     to the game's target (RoundScorePad).
 *   - Love Letter keeps each player's favor tokens, to the count the
 *     players set (TokenPad).
 *   - Analyze Me keeps which categories each player has won a card from
 *     (CategoryPad).
 *   - Dungeon Crawler Carl keeps the party's campaign sheet from session to
 *     session (CampaignSheetPad).
 *   - Taboo, Poetry for Neanderthals and Caroling Charades keep two teams'
 *     scores a turn at a time, with the table timer (TeamPad).
 *
 * A pad in code is by slug, so it works with no games query answer at all:
 * only its header waits for the game (its name and box art), grey while the
 * answer is out, and named from the pad itself if none comes. One from an
 * approved card needs the answer, which carries the cards.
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
  const pad = scorePadFor(slug, part);
  // No pad in code: the Score Calculator the owner approved for the game (waiting for the answer, while it is out).
  // A game inside it keeps its own cards under `game.part` (#575); one with none shows the game's.
  const cards = cardsOf(games.cards, slug, part);
  const stored = pad === undefined && isPlayable(cards?.calculator) ? cards.calculator : undefined;
  const note = pad === undefined && isNote(cards?.calculator) ? cards.calculator : undefined;
  const seats = seatsOf(cards?.setup);
  const books = game && cardBooks(game, games.cards?.get(`${slug}.${part}`)?.scoring ? part : undefined);
  const ruleLines = cards?.scoring ? ruleLinesOf(cards.scoring, books) : [];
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
          key={slug}
          slug={slug}
          rules={stored}
          seats={seats}
          startCount={startCount}
          ruleLines={ruleLines}
        />
      )}
      {stored?.type === 'sheet' && (
        <SheetPad key={slug} slug={slug} rules={stored} seats={seats} ruleLines={ruleLines} />
      )}
      {stored?.type === 'teams' && (
        <TeamPad key={slug} game={slug} stored={teamRulesOf(stored, game?.name ?? slug, ruleLines)} />
      )}
      {stored?.type === 'hands' && <HandsPad key={slug} slug={slug} rules={stored} ruleLines={ruleLines} />}
      {stored?.type === 'categories' && (
        <CategoryPad
          key={slug}
          game={slug}
          rules={{
            name: game?.name ?? slug,
            minPlayers: stored.minPlayers,
            maxPlayers: stored.maxPlayers,
            categories: stored.categories,
            rules: () => ruleLines,
          }}
          startCount={startCount}
        />
      )}
      {note && <CalculatorNote game={game?.name ?? slug} slug={slug} calculator={note} ruleLines={ruleLines} />}
      {pad?.kind === 'seven-wonders' && <SevenWondersPad />}
      {pad?.kind === 'ticket-to-ride' && <TicketToRidePad />}
      {pad?.kind === 'dominion' && <DominionPad />}
      {/* Keyed: Back from Golf to Hearts is the same route, and must not
          carry Golf's table (and save it as Hearts'). */}
      {pad?.kind === 'rounds' && <RoundScorePad key={pad.game} game={pad.game} />}
      {pad?.kind === 'tokens' && <TokenPad key={pad.game} game={pad.game} />}
      {pad?.kind === 'categories' && <CategoryPad key={pad.game} game={pad.game} rules={CATEGORY_GAMES[pad.game]} />}
      {pad?.kind === 'campaign' && <CampaignSheetPad key={pad.game} game={pad.game} />}
      {pad?.kind === 'teams' && <TeamPad key={pad.game} game={pad.game} />}
    </ScorePadFrame>
  );
}
