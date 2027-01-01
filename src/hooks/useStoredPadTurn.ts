import { useGames } from '../context/useGames';
import { HEAD_STARTS, PHASES, scorePadFor } from '../data/scoreCalculators';
import { cardsOf, teamRulesOf } from '../data/gameCards';
import { padSaveName, readTeamSave, savedTurn, type PadTurn } from '../utils/teamPad';
import { useStorage } from './useStorage';

/**
 * The turn of the team score pad's saved game (#912), read without mounting the pad. Null where the
 * game has no team pad or no game on.
 */
export function useStoredPadTurn(slug: string, part: string | undefined): PadTurn | null {
  const { cards } = useGames();
  const storage = useStorage();
  const card = cardsOf(cards, slug, part)?.calculator;
  if (card?.type !== 'teams' || scorePadFor(slug, part)) return null;
  const rules = { ...teamRulesOf(card, slug, () => []), secondStart: HEAD_STARTS[slug], phases: PHASES[slug] };
  try {
    const stored = storage.get(`gameroom:score:${padSaveName(slug) ?? slug}`);
    const save = readTeamSave(rules, JSON.parse(stored ?? 'null'));
    return save && savedTurn(rules, save);
  } catch {
    return null;
  }
}
