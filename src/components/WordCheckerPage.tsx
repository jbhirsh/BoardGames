import PageHeader from './PageHeader';
import RouteFallback from './RouteFallback';
import { useGames } from '../context/useGames';
import { WORD_CHECKER_GAME, WORD_CHECKER_NAME } from '../data/wordChecker';
import { findGame } from '../utils/subPages';
import WordChecker from './WordChecker';

/**
 * /word-checker: the word checker on a page of its own, for the game in
 * data/wordChecker.ts (Bananagrams), wearing its box art. Its card and
 * list row link here; its rules page opens the checker in place instead.
 * How a word is judged is WordChecker's. The checker is code, so it works
 * with no games query answer at all: only the header, which names the game
 * and wears its art, stays grey until the answer brings it; with no answer
 * to bring it, the header names the game from code and settles, as the
 * score pads' do.
 */
export default function WordCheckerPage() {
  const games = useGames();
  const game = findGame(games, WORD_CHECKER_GAME);

  return (
    <>
      <title>Word Checker · The Game Room</title>
      {game ? (
        <PageHeader title="Word Checker" desc={game.name} art={game} />
      ) : games.collectionStatus === 'loading' ? (
        <RouteFallback title="Word Checker" />
      ) : (
        <PageHeader title="Word Checker" desc={WORD_CHECKER_NAME} art={false} />
      )}

      <WordChecker />
    </>
  );
}
