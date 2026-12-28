import { useEffect, useState } from 'react';
import { query } from '../client/graphql';
import type { RulePiece } from '../data/rulePieces';
import { RulePicturesDocument } from '../gql/graphql';

export interface RulePicture {
  image: string;
  /** For a dark page, where the plain one is hard to see. */
  dark: string | null;
}
type RulePictures = ReadonlyMap<string, RulePicture>;

const NONE: RulePictures = new Map();

/** Kept for the visit once answered, by the names asked for: a game's rules open again and again. */
const kept = new Map<string, RulePictures>();

/** The pictures of these pieces. Empty while they load, or when they can't be. */
export function useRulePictures(names: readonly RulePiece[]): RulePictures {
  const key = names.join();
  const [, setAnswered] = useState('');
  useEffect(() => {
    if (key === '' || kept.has(key)) return;
    const controller = new AbortController();
    void query(RulePicturesDocument, { names: key.split(',') }, controller.signal).then((result) => {
      if (controller.signal.aborted || !result.ok) return;
      kept.set(key, new Map(result.data.rulePictures.map((p) => [p.name, p])));
      setAnswered(key);
    });
    return () => controller.abort();
  }, [key]);
  return kept.get(key) ?? NONE;
}
