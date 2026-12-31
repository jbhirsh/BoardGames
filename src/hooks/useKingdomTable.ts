import { FIRST_GAME } from '../utils/kingdomCards';
import { useKingdomPicks } from './useKingdomPicks';
import type { SetupCardState } from './useSetupCard';

/** Dominion's own card on New players, the one that has a Kingdom list of its own. */
export const isFirstKingdom = (cardKey: string, setup: SetupCardState | null): boolean =>
  cardKey === 'dominion' && setup?.hasLevels === true && !setup.experienced;

/**
 * The Kingdom list of the rules page on screen: New players' or the one chosen from scratch. `setup`
 * is the page's, with its New players / Experienced choice also switching the list the score pad reads.
 */
export function useKingdomTable(cardKey: string, setup: SetupCardState | null) {
  const { lists, setTable } = useKingdomPicks();
  const first = isFirstKingdom(cardKey, setup);
  const list = first ? 'first' : 'own';
  const { picked, set } = lists[list];
  return {
    setup:
      cardKey === 'dominion' && setup?.hasLevels
        ? {
            ...setup,
            setExperienced: (experienced: boolean) => {
              setTable(experienced ? 'own' : 'first');
              setup.setExperienced(experienced);
            },
          }
        : setup,
    picked,
    set,
    /** The pop-up's title. */
    title: first ? 'Recommended Kingdom cards' : 'Kingdom cards',
    /** Readies the list as a setup step opens the pop-up, filled with `preset` if given. */
    open: (preset?: readonly string[]) => {
      setTable(list);
      if (preset) set([...preset]);
      // New players never start from nothing.
      else if (first && picked.length === 0) set([...FIRST_GAME]);
    },
  };
}
