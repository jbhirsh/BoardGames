// The one edit sheet's view of a game (#456): the wishlist's items and the
// collection's games carry the same facts under different names, so the
// sheet reads them as an EditTarget and the server tells them apart by
// status. Pure: nothing here touches the network or the clock.

import type { Award, Game, KeywordId, WishlistItem } from '../data/types';
import { timeLabel } from './timeLabel';

/** Where a game lives, as the sheet's switch says it. */
export type Place = 'wanted' | 'arriving' | 'owned';

/** The labels of the switch, in order: forward only, so a game's own place and those after it are offered. */
export const PLACES: readonly { place: Place; label: string }[] = [
  { place: 'wanted', label: 'Wishlist' },
  { place: 'arriving', label: 'Coming soon' },
  { place: 'owned', label: 'Collection' },
];

export interface EditTarget {
  id: string;
  name: string;
  /** The sub-game the card showed when the pencil was tapped (a slug), whose cards the Setup and score row opens; none for the game itself. */
  part?: { slug: string; name: string };
  place: Place;
  /** Players, fewest and most. */
  min: number;
  max: number;
  /** Playing time, shortest and longest; 0 when unknown. */
  from: number;
  mins: number;
  /** The line its card shows. */
  short: string;
  /** The description, without a friend's quoted note. */
  desc: string;
  kw: KeywordId[];
  bgg?: number;
  /** A role-playing game's item, matched without a board-game id. */
  rpg?: number;
  year?: number;
  img?: string;
  /** The Arrives date as stored: an ISO date, or a label written earlier; empty for none. */
  arriving: string;
  /** Whether it has a published write-up. */
  hasWriteUp: boolean;
  /** The published write-up's sections, for the Descriptions row to open; empty for none. */
  writeUp: { heading: string; body: string }[];
  /** Its rulebook's address, once it has one. */
  rules?: string;
  rulesBytes?: number;
  /** Its honours, BoardGameGeek's and the owner's own (`own`), as the games query answers. */
  awards: Award[];
}

/** The short end of a playing time label ("30–45 min" is 30, "1–2 hrs" is 60), or the long end when it names one number. */
export function minutesFrom(dur: string, mins: number): number {
  const m = /^(\d+(?:\.\d+)?)\s*[–-]\s*\d+(?:\.\d+)?\s*(min|hrs?)/.exec(dur);
  return m ? Math.round(Number(m[1]) * (m[2] === 'min' ? 1 : 60)) : mins;
}

export function fromWishlist(item: WishlistItem): EditTarget {
  return {
    id: item.id,
    name: item.name,
    place: 'wanted',
    min: item.min,
    max: item.max,
    from: minutesFrom(item.dur, item.mins),
    mins: item.mins,
    short: item.short ?? '',
    desc: item.blurb,
    kw: item.kw,
    ...(item.bgg === undefined ? {} : { bgg: item.bgg }),
    ...(item.rpg === undefined ? {} : { rpg: item.rpg }),
    ...(item.year === undefined ? {} : { year: item.year }),
    ...(item.img ? { img: item.img } : {}),
    arriving: '',
    hasWriteUp: (item.detail?.length ?? 0) > 0,
    writeUp: item.detail ?? [],
    ...(item.rules ? { rules: item.rules } : {}),
    ...(item.rulesBytes === undefined ? {} : { rulesBytes: item.rulesBytes }),
    awards: item.awards,
  };
}

export function fromGame(game: Game, part?: { slug: string; name: string }): EditTarget {
  return {
    id: game.slug,
    name: game.name,
    ...(part ? { part: { slug: part.slug, name: part.name } } : {}),
    place: game.arriving === undefined ? 'owned' : 'arriving',
    min: game.min,
    max: game.max,
    from: minutesFrom(game.dur, game.mins),
    mins: game.mins,
    short: game.short,
    desc: game.desc,
    kw: game.kw,
    ...(game.bgg === undefined ? {} : { bgg: game.bgg }),
    ...(game.rpg === undefined ? {} : { rpg: game.rpg }),
    ...(game.img ? { img: game.img } : {}),
    arriving: game.arriving ?? '',
    hasWriteUp: game.detail.length > 0,
    writeUp: game.detail,
    ...(game.rules ? { rules: game.rules } : {}),
    ...(game.rulesBytes === undefined ? {} : { rulesBytes: game.rulesBytes }),
    awards: game.awards ?? [],
  };
}

/** "2 players", "2–4 players", "1 player". */
export function playersChip(min: number, max: number): string {
  if (max >= 99) return `${min}+ players`;
  const range = min === max ? `${min}` : `${min}–${max}`;
  return `${range} ${max === 1 ? 'player' : 'players'}`;
}

/** "45 min", "30–45 min", "1.5 hrs"; "Time" while unknown. */
export const minutesChip = (from: number, mins: number): string => timeLabel(from, mins) || 'Time';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a stored Arrives is a date the date picker can show. */
export const isIsoDate = (v: string) => ISO_DATE.test(v);

/** A stored Arrives as a card says it: "Dec 24" for a date, the label as it was written otherwise. */
export function arrivesText(stored: string): string {
  if (!isIsoDate(stored)) return stored;
  const [y, m, d] = stored.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
