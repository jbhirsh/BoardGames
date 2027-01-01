// What a rules page shows of its game, worked out from its cards (RulesPage.tsx).
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { tableFactsOf, firstPathOf, isNote } from '../data/gameCards';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { findGame, scoreLink } from '../utils/subPages';
import { rulebookPath } from '../utils/rulebooks';
import { citedPage } from '../utils/citations';
import { versionPages } from '../utils/versions';
import type { NavigateFunction } from 'react-router';
import type { PagerControls } from '../hooks/useVersionPager';
import type { useGames } from '../context/useGames';
import type { usePageSetup } from '../hooks/usePageSetup';
import type { rulebooks } from '../utils/rulebooks';
import { must, present } from '../../shared/must.ts';

type Game = NonNullable<ReturnType<typeof findGame>>;
type Book = ReturnType<typeof rulebooks>[number];
type Setup = ReturnType<typeof usePageSetup>;

export interface RulesViewInput {
  games: ReturnType<typeof useGames>;
  game: Game;
  book: Book;
  part: string | undefined;
  stored: Setup['stored'];
  partCards: Setup['partCards'];
  setup: Setup['setup'];
  versioned: boolean;
  owner: { admin: boolean; loaded: boolean };
  /** `column` says the helper sits beside the rulebook, where it may open by itself. The dock stays down. */
  helper: { choice: boolean | null; asked: boolean; column: boolean; firstSetupOpen: Setup['firstSetupOpen'] };
}

/** How scoring ends on this page. */
function endOf({ games, game, book, part, stored }: RulesViewInput) {
  // The calculator for this tab's game, a deck's Hearts having its own; else the game's (scoreLink).
  const scorePath = scoreLink(games.cards, game.slug, book.part);
  // With no playable calculator, Scoring Rules show here, as no pad has them. A `none` or `needs-custom`
  // card's note leads.
  const calculatorNote = scorePath === null && isNote(stored?.calculator) ? stored.calculator : undefined;
  const sub = game.subgames?.find((s) => s.slug === part);
  // Only true of a co-operative game: Speed or Werewolf keep no points either, and have winners and losers.
  const noPoints =
    calculatorNote?.type === 'none' && (sub?.kw ?? game.kw).includes('cooperative')
      ? 'No points are kept. You win or lose together.'
      : undefined;
  const gameEnd =
    (stored?.scoring?.rules.length ?? 0) > 0 ||
    noPoints !== undefined ||
    calculatorNote?.type === 'needs-custom' ||
    scorePath !== null;
  return { sub, scorePath, calculatorNote, noPoints, gameEnd };
}

/** A version with its own rulebook (Cities & Knights) uses its own tutorial and setup card, never the base's. */
function ownBook({ game, book, partCards, setup, versioned }: RulesViewInput) {
  const aloneBook = versioned && book.kind !== undefined && book.kind !== 'extension';
  const tutorial = aloneBook ? must(must(game.subgames).find((s) => s.slug === book.part)).yt || game.yt : game.yt;
  return { aloneBook, tutorial, setupHere: aloneBook && !partCards?.setup ? null : setup };
}

export function rulesView(input: RulesViewInput) {
  const { games, game, book, part, stored, owner, helper } = input;
  const end = endOf(input);
  const own = ownBook(input);
  const howtoJson = book.part === undefined ? stored?.howto : undefined;
  // Her campaign's results are logged at Game end, with or without Scoring Rules. The tab's place is held while the
  // session is asked, which only her browser does.
  const gameEnd = end.gameEnd || (game.slug === CAMPAIGN_GAME && (owner.admin || !owner.loaded));
  // A turn length gives the helper its Timer tab (#912).
  const timed = tableFactsOf(games.cards, game.slug, part).turnSeconds !== undefined;
  const hasHelper = Boolean(howtoJson || own.setupHere || gameEnd || game.houseRules || timed);
  const helperOpen = helper.choice ?? (helper.asked || (helper.column && helper.firstSetupOpen === true));
  // A starter the rules fix leaves nobody to pick.
  const pickable = !tableFactsOf(games.cards, game.slug, part).starter;
  const firstPath = firstPathOf(games.cards, game.slug, part);
  // Tutorial sits under How to play's choices, else under the tabs. Score is a card opening Game end.
  const headerButtonCount = [pickable && !own.setupHere, game.slug === WORD_CHECKER_GAME].filter(Boolean).length;
  return { ...end, gameEnd, ...own, hasHelper, helperOpen, pickable, firstPath, headerButtonCount };
}

export type RulesView = ReturnType<typeof rulesView>;

/** An add-on game's pager, turned to `at`: rulebooks, then rulebook-less add-ons. */
export function addOnPager(
  game: Game,
  at: string | undefined,
  arrival: object | undefined,
  navigate: NavigateFunction,
): PagerControls {
  const pages = versionPages(game);
  return {
    name: must(pages[0]).label,
    fitting: pages.slice(1).map((p) => ({ name: p.label })),
    pages: pages.length,
    at: pages.findIndex((p) => p.part === at),
    go: (to) =>
      void navigate(rulebookPath(game.slug, must(pages[(to + pages.length) % pages.length]).part), {
        replace: true,
        state: arrival,
      }),
  };
}

/**
 * A citation opens the reader at ?page=N, not a raw PDF (Android downloads; iOS shows page one).
 * The quotes ride router state, so shared links mark nothing. preventScrollReset avoids bouncing.
 * New-tab clicks stay the browser's.
 */
export function showCitation(
  { game, arrival, navigate }: { game: Game; arrival: object | undefined; navigate: NavigateFunction },
  href: string,
  quote = '',
  ...others: readonly string[]
) {
  const cited = present(citedPage(href, game));
  void navigate(rulebookPath(game.slug, cited.book.part, cited.page), {
    replace: true,
    state: { ...arrival, quote, ...(others.length > 0 ? { more: others.map((q) => ({ quote: q })) } : {}) },
    preventScrollReset: true,
  });
  return true;
}
