import { createContext, use } from 'react';
import { KINGDOM_LIST } from '../utils/kingdomCards';

interface CardPicturesValue {
  /** By card name: null while they load. */
  pictures: ReadonlyMap<string, string> | null;
  /** Long rules, whose credit goes under each list of cards. */
  long: boolean;
}

/** Null outside rules that show card pictures. */
export const CardPicturesContext = createContext<CardPicturesValue | null>(null);

/** Each pictured card's full name, by the name rules use: "Harem" for "Harem (Farm)". */
const FULL_NAMES = new Map(
  ['Copper', 'Silver', 'Gold', 'Estate', 'Duchy', 'Province', 'Curse', ...KINGDOM_LIST.map((c) => c.name)].map(
    (name) => [name.replace(/ \(.*/, ''), name],
  ),
);

export const isPictured = (name: string) => FULL_NAMES.has(name);

/** A card's picture: null while it loads, undefined when the words name no pictured card. */
export function useCardPicture(name: string | undefined): string | null | undefined {
  const shown = use(CardPicturesContext);
  const full = name === undefined ? undefined : FULL_NAMES.get(name);
  if (!shown || full === undefined) return undefined;
  return shown.pictures === null ? null : shown.pictures.get(full);
}
