// The owner's cover and framing, `{ imageId, zoom, x, y }` (BoxArtPick). Ranges held here, as
// the API is callable without the page; rounding makes -0 and 0.1 + 0.2 store alike. The
// resolver checks imageId is one of the game's editions.

import type { BoxArtPlace } from './coverArt.js';

/** A cover chosen, with how it is placed in the square. */
export interface BoxArtPick extends BoxArtPlace {
  /** BoardGameGeek's image id (`pic<id>`) of the chosen edition's cover. */
  imageId: number;
}

const unit = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * 1000) / 1000 + 0 : null;

/** The pick, cleaned, or null when anything in it is out of range or missing. */
export function parsePick(raw: unknown): BoxArtPick | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { imageId, zoom, x, y, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (typeof imageId !== 'number' || !Number.isSafeInteger(imageId) || imageId <= 0) return null;
  const parts = [unit(zoom), unit(x), unit(y)];
  if (parts.some((p) => p === null)) return null;
  const [z, px, py] = parts as [number, number, number];
  return { imageId, zoom: z, x: px, y: py };
}
