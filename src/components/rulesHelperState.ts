// What the Rule Helper card (RulesHelper.tsx) works out: which tab, which player count, which lines.
import { ruleCountsOf, ruleLinesOf, seatsOfGame, type cardsOf } from '../data/gameCards';
import { countMatters } from '../data/setupLines';
import { cardBooks } from '../utils/rulebooks';
import type { Game, SubGame } from '../data/types';
import type { useHelperPicks } from '../hooks/useHelperPicks';
import type { usePageSetup } from '../hooks/usePageSetup';
import type { HelperTab } from './RuleHelper';

type Picks = ReturnType<typeof useHelperPicks>;
type Setup = ReturnType<typeof usePageSetup>['setup'];
type Stored = ReturnType<typeof usePageSetup>['stored'];
type Howto = NonNullable<ReturnType<typeof cardsOf>>['howto'];

/** How to play's count, levels and pickers, from the setup card's and the card's own. */
export function howtoView(setup: Setup, howto: Howto | undefined, picks: Picks) {
  const { own } = picks;
  const players = own && own.against === (setup?.players ?? null) ? own.n : (setup?.players ?? null);
  const hasLevels = setup?.hasLevels || howto?.lines.some((l) => l.level !== null) === true;
  const experienced = setup?.hasLevels ? setup.experienced : picks.experienced;
  const counts = howto?.lines.some((l) => l.counts !== null)
    ? [...new Set([...(setup?.card.counts ?? []), ...howto.lines.flatMap((l) => l.counts ?? [])])].sort((x, y) => x - y)
    : null;
  return { players, hasLevels, experienced, counts };
}

/**
 * Game end uses the count picked on any Rule Helper tab, asking where rules differ. A deck game uses
 * only its own seats.
 */
export function endView({
  game,
  part,
  stored,
  scoringBook,
  setup,
  deckGame,
  gameCount,
  picks,
  howtoPlayers,
}: {
  game: Game;
  part: string | undefined;
  stored: Stored;
  /** The part's own scoring card, when it has one. */
  scoringBook: unknown;
  setup: Setup;
  deckGame: SubGame | undefined;
  gameCount: number | null;
  picks: Picks;
  howtoPlayers: number | null;
}) {
  const sub = game.subgames?.find((s) => s.slug === part);
  const ruleCounts = stored?.scoring
    ? ruleCountsOf(stored.scoring, setup?.card.counts ?? seatsOfGame(sub ?? game), deckGame)
    : null;
  // A setup card whose lines are the same at every count stands at its first one, which nobody picked.
  const cardPlayers = picks.own ? howtoPlayers : setup && countMatters(setup.card) ? setup.players : null;
  const players = deckGame ? gameCount : cardPlayers;
  const lines = stored?.scoring
    ? ruleLinesOf(stored.scoring, players, cardBooks(game, scoringBook ? part : undefined))
    : [];
  return { ruleCounts, players, lines };
}

/** A tab picked on another rulebook part may not exist on this one: the card then opens on its first. */
export function helperTabOf(picked: HelperTab | null | undefined, has: Record<HelperTab, boolean>): HelperTab {
  if (picked && has[picked]) return picked;
  return (['setup', 'howto', 'timer', 'end', 'campaign'] as const).find((tab) => has[tab]) ?? 'ask';
}
