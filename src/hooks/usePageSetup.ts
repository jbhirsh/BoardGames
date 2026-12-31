import { useEffect, useRef, useState } from 'react';
import { useGames } from '../context/useGames';
import { focusTarget } from '../client/focus';
import { cardsOf, setupCardOf, withExtension, type GameCards } from '../data/gameCards';
import type { Game } from '../data/types';
import { cardBooks } from '../utils/rulebooks';
import { useSetupCard } from './useSetupCard';
import { must } from '../../shared/must.ts';

/** What a setup line's chip calls an add-on's rulebook: its short name, "5–6" for "5–6 Player Extension". */
const chipName = (addOn: { name: string; rulesLabel?: string }) =>
  addOn.rulesLabel ?? addOn.name.replace(' Player Extension', '');

/**
 * Expansions and tabs cite their own rulebook as book 1, which chips name. This is the tab `part`
 * is, if it has one.
 */
function tabFor(game: Game | undefined, part: string | undefined) {
  const addOn = game?.subgames?.find((s) => s.slug === part);
  if (addOn?.kind === 'expansion' || addOn?.kind === 'extension') return { slug: addOn.slug, label: chipName(addOn) };
  if (addOn) return undefined;
  const moreRules = game?.moreRules?.find((r) => r.slug === part);
  return moreRules && { slug: moreRules.slug, label: moreRules.label };
}

/** The setup card a rules page shows for its game and tab, and the cards it was made from. */
export function usePageSetup(
  game: Game | undefined,
  slug: string | undefined,
  part: string | undefined,
  seats: number,
  /** The campaign picker's cut of each card: its floor or heroes. */
  shape: (cards: GameCards | undefined) => GameCards | undefined = (cards) => cards,
) {
  const games = useGames();
  // The owner's approved setup and score cards (#517). A part or tab may have its own (#575), keyed `game.part`;
  // otherwise the game's.
  const partCards = shape(games.cards?.get(`${slug}.${part}`));
  const stored = shape(cardsOf(games.cards, slug ?? '', part));
  const addOn = game?.subgames?.find((s) => s.slug === part);
  const tabAt = tabFor(game, part);
  const tab = partCards?.setup ? tabAt : undefined;
  // A part with no card of its own shows the game's, drafted from the game's books.
  const booksOf = (own: unknown) => game && cardBooks(game, own ? part : undefined);
  // The part's approved card, else the game's, for the saved table's count, else the player filter's (or null).
  const approvedSetup = partCards?.setup ?? stored?.setup;
  const tabSetup = approvedSetup ? setupCardOf(approvedSetup, tab, booksOf(partCards?.setup)) : undefined;
  // An extension's page asks for the count first, as the base game's does with it (withExtension).
  const ownSetup = tabSetup && addOn?.kind === 'extension' ? { ...tabSetup, asks: true } : tabSetup;
  // The game's own tab also seats the counts only its extension does, with the extension's steps (Catan's 5 and 6).
  const extension = part === undefined ? game?.subgames?.find((s) => s.kind === 'extension') : undefined;
  const extensionSetup = extension && games.cards?.get(`${slug}.${extension.slug}`)?.setup;
  const storedSetup =
    ownSetup && extension && extensionSetup
      ? withExtension(
          ownSetup,
          setupCardOf(
            extensionSetup,
            { slug: extension.slug, label: chipName(extension) },
            cardBooks(must(game), extension.slug),
          ),
        )
      : ownSetup;
  // Before the campaign picker's cut, so a tick on another floor's line isn't dropped.
  const uncut = games.cards?.get(`${slug}.${part}`)?.setup ?? cardsOf(games.cards, slug ?? '', part)?.setup;
  const setup = useSetupCard(partCards?.setup ? `${slug}.${part}` : (slug ?? ''), seats, storedSetup, uncut?.lines);
  // Read once the games and cards are in: a cold load mounts the page before either.
  const [firstSetupOpen, setFirstSetupOpen] = useState<boolean | null>(null);
  if (
    firstSetupOpen === null &&
    !games.stale &&
    games.collectionStatus === 'loaded' &&
    games.cardsStatus === 'loaded'
  ) {
    setFirstSetupOpen(setup?.picking ?? false);
  }
  // Swapping count picker for list unmounts the focused control. The Rule Helper button takes focus
  // if nothing else has.
  const setupShape = setup ? `${setup.picking}` : null;
  const lastShape = useRef(setupShape);
  useEffect(() => {
    const was = lastShape.current;
    lastShape.current = setupShape;
    // From no card at all the page is only arriving: nothing was swapped out from under the reader.
    if (was === null || was === setupShape) return;
    if (document.activeElement === document.body) focusTarget(document, 'setup');
  }, [setupShape]);
  return { partCards, stored, setup, firstSetupOpen };
}
