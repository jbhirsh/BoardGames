// The rules page's state from its address and its game (RulesPage.tsx).
import { useEffect, useRef, useState } from 'react';
import { useLocation, type Location } from 'react-router';
import { focusTarget } from '../client/focus';
import { useTableCount } from '../hooks/useTableCount';
import { isDeck } from '../utils/filterGames';
import type { findGame } from '../utils/subPages';
import { backToPage, cameFromList, cameFromPage, FROM_LIST } from '../utils/fromList';
import { citationsIn } from '../utils/citations';
import type { rulebooks } from '../utils/rulebooks';
import { must } from '../../shared/must.ts';

function askedTab(helper: unknown): 'campaign' | 'end' | 'setup' | null {
  if (helper === 'campaign') return 'campaign';
  if (helper === 'pick') return 'setup';
  return helper === 'calculator' ? 'end' : null;
}

export function useRulesLocation() {
  // Passed by tabs and chat links, which replace history, so Back returns where the visitor came
  // from. A citation's state also carries its words (showCitation).
  const location = useLocation();
  const { search, key, pathname } = location;
  const { state } = location as Location<unknown>;
  // A tool's page the rules were opened from (backTo) is kept across the tabs too, so Back still lands there.
  const backTo = backToPage(state);
  const arrival = cameFromList(state) ? FROM_LIST : backTo === undefined ? undefined : cameFromPage(backTo);
  const quote = (state as { quote?: unknown } | null)?.quote;
  const endPage = (state as { endPage?: unknown } | null)?.endPage;
  // The other passages a chip or a citation marks on the same page.
  const more = (state as { more?: unknown } | null)?.more;
  // Set by the campaign's old address (CampaignRedirect), or by Back from a full page the Rule
  // Helper opened (HelperFold). The Rule Helper opens on that tab.
  const [asked] = useState(() => askedTab((state as { helper?: unknown } | null)?.helper));
  return { search, key, pathname, arrival, quote, endPage, more, asked };
}

/** A game inside a deck keeps its own count here, chosen on the deck's overview or in a pop-up. */
export function useDeckChoice(game: ReturnType<typeof findGame>, slug: string | undefined, part: string | undefined) {
  const deck = game !== undefined && isDeck(game.subgames);
  const deckGame = deck ? must(game.subgames).find((s) => s.slug === part) : undefined;
  const [deckCount, setDeckCount] = useTableCount(deckGame ? `${slug}.${part}` : null);
  // A game that seats one count only (Euchre: 4) has nothing to ask.
  const onlyCount = deckGame && deckGame.min === deckGame.max ? deckGame.min : null;
  const fits = deckGame && deckCount !== null && deckCount >= deckGame.min && deckCount <= deckGame.max;
  const gameCount = onlyCount ?? (fits ? deckCount : null);
  const [dismissed, setDismissed] = useState(false);
  return { deck, deckGame, gameCount, setDeckCount, dismissed, closePopup: () => setDismissed(true) };
}

/** The players pop-up opens with the page, so closing it focuses the Setup tab or the Rule Helper button. */
export function useFocusSetupOnClose(popupOpen: boolean) {
  const wasOpen = useRef(popupOpen);
  useEffect(() => {
    const closed = wasOpen.current && !popupOpen;
    wasOpen.current = popupOpen;
    if (closed) focusTarget(document, 'setup');
  }, [popupOpen]);
}

type Book = ReturnType<typeof rulebooks>[number];

/**
 * After an answer, pre-warm the first page cited in another tab, as phones take seconds on
 * picture-heavy pages. Only one, so the reader's own isn't evicted (two stay open). Not once
 * failed.
 */
export function useWarmCited(game: ReturnType<typeof findGame>, book: Book | undefined, failed: boolean) {
  // The page an answer cites in another tab, opened and drawn unseen.
  const [warm, setWarm] = useState<readonly { src: string; page: number }[]>([]);
  const warmCited = (answer: string, askedOn: Book) => {
    if (failed || !game || !book) return;
    const other = citationsIn(answer, game, askedOn).find((c) => c.book.pdf !== book.pdf);
    setWarm(other ? [{ src: other.book.pdf, page: other.page }] : []);
  };
  return { warm, warmCited };
}
