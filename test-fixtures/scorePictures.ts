import pictures from './score-pictures.json' with { type: 'json' };

/** The score sheets' picture library, as the games query answers it. `npm run score-pictures` fills a database from it. */
export const SCORE_PICTURES = (pictures as { name: string; image: string; dark?: string; framed?: boolean }[]).map(
  ({ name, image, dark = null, framed = false }) => ({ name, image, dark, framed }),
);
