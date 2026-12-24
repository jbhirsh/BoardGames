import pads from './score-pads.json' with { type: 'json' };

/**
 * Score cards for games with formerly coded pads (#575), and coded pads' Scoring Rules, as approved answers.
 * score-pads.json keys `<game>|<kind>` or `<game>|<part>|<kind>`.
 */
export const SCORE_PAD_CARDS = Object.entries(pads).map(([key, body]) => {
  const at = key.split('|');
  const kind = at.pop()!;
  return { gameId: at.join('.'), kind, body: JSON.stringify(body) };
});
