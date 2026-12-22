/**
 * The icons of the keywords and of the time options, as the inner markup of a
 * 24px stroke icon (Lucide's, ISC, and a few drawn to match). Static strings of
 * our own, rendered by KeywordIcon; never built from data.
 */
import type { KeywordId } from '../data/types';

export const KEYWORD_ICON_PATHS: Record<KeywordId, string> = {
  social:
    '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" /><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />',
  bluffing:
    '<path d="M10 11h.01" /><path d="M14 6h.01" /><path d="M18 6h.01" /><path d="M6.5 13.1h.01" /><path d="M22 5c0 9-4 12-6 12s-6-3-6-12c0-2 2-3 6-3s6 1 6 3" /><path d="M17.4 9.9c-.8.8-2 .8-2.8 0" /><path d="M10.1 7.1C9 7.2 7.7 7.7 6 8.6c-3.5 2-4.7 3.9-3.7 5.6 4.5 7.8 9.5 8.4 11.2 7.4.9-.5 1.9-2.1 1.9-4.7" /><path d="M9.1 16.5c.3-1.1 1.4-1.7 2.4-1.4" />',
  deduction: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6"/>',
  strategy: '<path d="M5 21h14M7 21V10M17 21V10M5 10h14M5 10V4h3v2h2V4h4v2h2V4h3v6"/>',
  negotiation: '<path d="m7 4-4 4 4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>',
  abstract:
    '<rect x="3" y="3" width="7.500" height="7.500" rx="1"/><circle cx="17.250" cy="6.750" r="3.750"/><path d="M6.750 13.500 10.500 21h-7.500z"/><path d="m17.250 13.500 3.750 3.750-3.750 3.750-3.750-3.750z"/>',
  'deck-building': '<g transform="translate(0 1.5)"><path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5"/></g>',
  cooperative: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14c2 .6 3.3 2.5 3.5 6"/>',
  party: '<path d="m4 20 4-11 7 7zM13 4v2M18 7l-1.5 1.5M20 12h-2M9 4v0"/>',
  adult: '<path d="M8 3h8l-1 7a3 3 0 0 1-6 0zM12 13v8M8 21h8"/>',
  active: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  creative:
    '<path d="M12 3a9 9 0 0 0 0 18c1.500 0 2-1 2-2 0-1.500-1-2-1-3s1-2 2.500-2H18a3 3 0 0 0 3-3 9 9 0 0 0-9-8zM7.500 11h.01M10 7.500h.01M14.500 7.500h.01"/>',
  'card-game':
    '<g transform="translate(0 1)"><path d="M17.28 9.05a5.5 5.5 0 1 0-10.56 0A5.5 5.5 0 1 0 12 17.66a5.5 5.5 0 1 0 5.28-8.6Z" /><path d="M12 17.66L12 22" /></g>',
  word: '<path d="M15 12h6" /><path d="M15 6h6" /><path d="m3 13 3.553-7.724a.5.5 0 0 1 .894 0L11 13" /><path d="M3 18h18" /><path d="M4 11h6" />',
  family: '<path d="m3 11 9-8 9 8M5 10v10h14V10M12 18s-3-2-3-4a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 2-3 4-3 4z"/>',
  classic: '<circle cx="12" cy="9" r="6"/><path d="m9 14-1.5 7L12 18.5 16.5 21 15 14"/>',
  thematic: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
  'hidden-roles':
    '<g transform="translate(0 -1)"><path d="M3 8c3 1.500 5 2 9 2s6-.5 9-2c0 6-3 10-9 10S3 14 3 8zM8.500 12.500h.01M15.500 12.500h.01"/></g>',
  'quick-play': '<circle cx="12" cy="14" r="7"/><path d="M12 10v4l2 2M9 2h6"/>',
};

/**
 * Where a drawing's ink sits off the 24px box's middle (Lucide draws some icons low or high), as units to
 * move it back by: a pill centres the box, so an icon with its ink off the middle reads as off-centre.
 * Measured on the rendered ink, at 10x.
 */
const INK_OFFSETS: Partial<Record<KeywordId, readonly [number, number]>> = {
  deduction: [-0.75, -0.75],
  strategy: [0, -0.5],
  'card-game': [0, -1],
  word: [0, 0.5],
  family: [0, 0.5],
  thematic: [0, -0.5],
  'quick-play': [0, 0.5],
  classic: [-2.8, 0],
};
for (const [id, [dx, dy]] of Object.entries(INK_OFFSETS) as [KeywordId, readonly [number, number]][])
  KEYWORD_ICON_PATHS[id] = `<g transform="translate(${dx} ${dy})">${KEYWORD_ICON_PATHS[id]}</g>`;

export const TIME_ICON_PATHS = {
  infinity:
    '<path d="M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z" />',
  'pie-15':
    '<circle cx="12" cy="12" r="9" stroke-opacity=".7"/><path d="M12 12V3a9 9 0 0 1 9 9z" fill="currentColor" fill-opacity=".4"/>',
  'pie-30':
    '<circle cx="12" cy="12" r="9" stroke-opacity=".7"/><path d="M12 12V3a9 9 0 0 1 0 18z" fill="currentColor" fill-opacity=".4"/>',
  'pie-60': '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4" stroke-opacity=".7"/>',
} as const;
