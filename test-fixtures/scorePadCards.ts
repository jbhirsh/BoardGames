import pads from './score-pads.json' with { type: 'json' };

/**
 * The score cards of the games whose pads were written in code (#575), and the Scoring Rules of the pads that
 * still are, as the games query answers approved cards: score-pads.json keys them `<game>|<kind>` or `<game>|<part>|<kind>`.
 */
export const SCORE_PAD_CARDS = Object.entries(pads).map(([key, body]) => {
  const at = key.split('|');
  const kind = at.pop()!;
  return { gameId: at.join('.'), kind, body: JSON.stringify(body) };
});
