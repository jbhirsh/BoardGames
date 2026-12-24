// The BoardGameGeek id the owner types or pastes for a wishlist game (#367).
//
// Pure, so it tests directly (bggId.property.test.ts): it takes outside input
// and never throws.

/** The biggest id a `bgg_id` column holds: a 32-bit signed integer. */
const ID_MAX = 2_147_483_647;

/** `boardgamegeek.com/boardgame/453740/container`, with or without the scheme, `www.` and slug. */
const LINK_RE = /^(?:https?:\/\/)?(?:www\.)?boardgamegeek\.com\/(?:boardgame|boardgameexpansion)\/(\d+)(?:[/?#].*)?$/i;

/** The id in a pasted BGG game link or bare number; null otherwise. */
export function parseBggId(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  const digits = /^\d+$/.test(text) ? text : LINK_RE.exec(text)?.[1];
  if (digits === undefined) return null;
  const id = Number(digits);
  return Number.isSafeInteger(id) && id > 0 && id <= ID_MAX ? id : null;
}

/**
 * A pasted link or number: board game or RPG (/rpg/ or /rpgitem/). Ids are numbered apart, so
 * an RPG id alone could be another game.
 */
export function parseBggRef(raw: unknown): { id: number; rpg: boolean; family: boolean } | null {
  const id = parseBggId(raw);
  if (id !== null) return { id, rpg: false, family: false };
  if (typeof raw !== 'string') return null;
  // `boardgamegeek.com/rpg/118267/slug` or `/rpgitem/472442/slug`; no link makes NaN, which is no safe integer.
  const match = /^(?:https?:\/\/)?(?:www\.)?boardgamegeek\.com\/(?:rpg|rpgitem)\/(\d+)(?:[/?#].*)?$/i.exec(raw.trim());
  const rpgId = Number(match?.[1]);
  // `/rpg/` is a line of games (a family) holding many items, `/rpgitem/` one book or product.
  return Number.isSafeInteger(rpgId) && rpgId > 0 && rpgId <= ID_MAX
    ? { id: rpgId, rpg: true, family: /boardgamegeek\.com\/rpg\//i.test(raw) }
    : null;
}
