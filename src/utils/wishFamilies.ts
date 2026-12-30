import type { WishlistItem } from '../data/types';
import { must } from '../../shared/must.ts';

/** The most hops from a game to the one its family hangs on, so a loop in the data ends. */
const MOST_HOPS = 5;

/**
 * A family's name: the expanded game, followed up while itself a wished expansion (Dragon Academy
 * of Wyrmspan of Wingspan). It may be in the collection (Dominion) without an entry.
 */
function familyName(item: WishlistItem, byName: ReadonlyMap<string, WishlistItem>): string {
  let name = item.expands ?? item.name;
  for (let hops = 0; hops < MOST_HOPS; hops++) {
    const next = byName.get(name)?.expands;
    if (!next) break;
    name = next;
  }
  return name;
}

/** Which games are one family, worked out from the whole wishlist so it holds whatever the filters hide. */
export interface FamilyIndex {
  /** Multi-page families by first page id: base first, then list order. */
  pagesOf: ReadonlyMap<string, readonly WishlistItem[]>;
  /** The id of the first page of the family each game of more than one is in. */
  headOf: ReadonlyMap<string, string>;
}

export function indexFamilies(all: readonly WishlistItem[]): FamilyIndex {
  const byName = new Map(all.map((w) => [w.name, w]));
  const family = new Map<string, WishlistItem[]>();
  for (const w of all) {
    const name = familyName(w, byName);
    family.set(name, [...(family.get(name) ?? []), w]);
  }
  const pagesOf = new Map<string, readonly WishlistItem[]>();
  const headOf = new Map<string, string>();
  for (const members of family.values()) {
    if (members.length < 2) continue;
    // The base game, when it is on the wishlist, is the first page.
    const pages = [...members.filter((m) => !m.expands), ...members.filter((m) => m.expands)];
    pagesOf.set(must(pages[0]).id, pages);
    for (const p of pages) headOf.set(p.id, must(pages[0]).id);
  }
  return { pagesOf, headOf };
}

/** The wishlist as a list of entries: one a family, the rest as they were. */
export interface CollapsedWishlist {
  /** What the list shows: a family's first page stands for all of it, where its first shown member was. */
  items: WishlistItem[];
  pagesOf: FamilyIndex['pagesOf'];
}

/**
 * One entry per family (Dominion's wished expansions together). `shown` is filtered; the index
 * covers all.
 */
export function collapseWith(shown: readonly WishlistItem[], index: FamilyIndex): CollapsedWishlist {
  const items: WishlistItem[] = [];
  const emitted = new Set<string>();
  for (const w of shown) {
    const head = index.headOf.get(w.id);
    if (!head) items.push(w);
    else if (!emitted.has(head)) {
      emitted.add(head);
      items.push(must(must(index.pagesOf.get(head))[0]));
    }
  }
  return { items, pagesOf: index.pagesOf };
}

/** `collapseWith`, for a wishlist not yet indexed. */
export const collapseFamilies = (shown: readonly WishlistItem[], all: readonly WishlistItem[]): CollapsedWishlist =>
  collapseWith(shown, indexFamilies(all));

/** Every page of the family a game is in, itself among them; just the game when it is alone. */
export function familyOf(item: WishlistItem, all: readonly WishlistItem[]): readonly WishlistItem[] {
  const { pagesOf, items } = collapseFamilies([item], all);
  return pagesOf.get(must(items[0]).id) ?? [item];
}

/**
 * A family picker's page name, without the base game's ("Dominion: Seaside" is Seaside), so three
 * fit a line.
 */
export function versionLabel(item: WishlistItem, pages: readonly WishlistItem[]): string {
  for (const lead of [item.expands, ...pages.map((p) => p.name)]) {
    if (lead && item.name.startsWith(`${lead}: `)) return item.name.slice(lead.length + 2);
  }
  return item.name;
}
