import { useMemo } from 'react';
import { useParams } from 'react-router';
import { padSwitches, staysInCode } from '../data/padSwitch';
import { codePadInProgress } from '../hooks/codePadInProgress';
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
/** The players a card or token pad written in code seats; the others carry their own. */
const codeSeats = (pad: ScorePad) => {
  // Only a pad that can switch asks (data/padSwitch.ts), and each of those names its game.
  const { game } = pad as { game: string };
  const rules =
    (CARD_GAMES as Record<string, { minPlayers: number; maxPlayers: number } | undefined>)[game] ??
    (TOKEN_GAMES as Record<string, { minPlayers: number; maxPlayers: number } | undefined>)[game];
  return rules && { min: rules.minPlayers, max: rules.maxPlayers };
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
 * The approved cards replace a pad in code once they can (data/padSwitch.ts),
 * so such a pad waits for the games query answer, and shows if none comes.
 *
 * A pad that stays in code works with no answer at all:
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
  const gameName = game?.name ?? slug;
  const inCode = scorePadFor(slug, part);
  // A pad that can switch to the approved cards (data/padSwitch.ts), unless a game is under way on it here.
  const canSwitch = useMemo(() => {
    const found = scorePadFor(slug, part);
    return found !== undefined && !staysInCode(found) && !codePadInProgress(found);
  }, [slug, part]);
  const switched = canSwitch && padSwitches(games.cards?.get(part ? `${slug}.${part}` : slug));
  // Until the answer says which pad it is, neither is drawn (a failed answer shows the code pad).
  const waiting = canSwitch && games.collectionStatus === 'loading';
  const pad = switched || waiting ? undefined : inCode;
  // A stored pad of a game inside one saves and cites under that part.
  const storedPart = switched ? part : undefined;
  // And a switched team or category pad saves apart from the code pad, whose key it would otherwise take.
  const saveAs = switched ? `card:${part ? `${slug}.${part}` : slug}` : undefined;
  // No pad in code: the Score Calculator the owner approved for the game (waiting for the answer, while it is out).
  // A game inside it keeps its own cards under `game.part` (#575); one with none shows the game's.
  const cards = cardsOf(games.cards, slug, part);
  const stored = pad === undefined && !waiting && isPlayable(cards?.calculator) ? cards.calculator : undefined;
  const note = inCode === undefined && isNote(cards?.calculator) ? cards.calculator : undefined;
  // A switched pad with no approved setup card keeps the seats it had in code.
  const seats = (!cards?.setup && switched && inCode && codeSeats(inCode)) || seatsOf(cards?.setup);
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
      loading={waiting || (!game && games.collectionStatus === 'loading')}
      padGame={padGame}
    >
      {stored?.type === 'scoreboard' && (
        <ScoreboardPad
          key={`${slug}/${part}`}
          slug={slug}
          part={storedPart}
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
          part={storedPart}
          rules={stored}
          seats={seats}
          ruleLines={ruleLines}
        />
      )}
      {stored?.type === 'teams' && (
        <TeamPad
          key={`${slug}/${part}`}
          game={slug}
          part={storedPart}
          saveAs={saveAs}
          stored={teamRulesOf(stored, gameName, ruleLines)}
        />
      )}
      {stored?.type === 'hands' && (
        <HandsPad key={`${slug}/${part}`} slug={slug} part={storedPart} rules={stored} ruleLines={ruleLines} />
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
