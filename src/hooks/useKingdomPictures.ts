import { useEffect, useState } from 'react';
import { query } from '../client/graphql';
import { KingdomPicturesDocument } from '../gql/graphql';

type KingdomPictures = ReadonlyMap<string, string>;

/** No pictures, as when they can't be loaded: each card is its name and cost. */
const NONE: KingdomPictures = new Map();

/** Kept for the visit once answered, as the picker opens and closes: the small pictures, and the whole cards. */
const kept: { small: KingdomPictures | null; whole: KingdomPictures | null } = { small: null, whole: null };

/** Dominion's pictures by card name, or null while they load: small ones, or `whole` cards. */
export function useKingdomPictures(whole: boolean): KingdomPictures | null {
  const kind = whole ? 'whole' : 'small';
  const [pictures, setPictures] = useState(kept[kind]);
  useEffect(() => {
    if (kept[kind]) return;
    void query(KingdomPicturesDocument, { whole }).then((result) => {
      if (result.ok) kept[kind] = new Map(result.data.kingdomPictures.map((p) => [p.name, p.image]));
      setPictures(kept[kind] ?? NONE);
    });
  }, [kind, whole]);
  return pictures;
}
