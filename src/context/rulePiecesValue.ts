import { createContext, use } from 'react';
import type { RulePiece } from '../data/rulePieces';
import type { PieceWords } from '../data/ruleWords';
import type { RulePicture } from '../hooks/useRulePictures';
import { markPieces, type Phrase } from '../utils/markPieces';

export interface RulePiecesValue {
  list: readonly PieceWords[];
  phrases: readonly Phrase[];
  /** The same before any picture is in. */
  named: readonly Phrase[];
  pictures: ReadonlyMap<RulePiece, RulePicture & { size: readonly [number, number] }>;
  /** The pictures stand in the words, for the owner to check a card. Otherwise a tap opens each. */
  shown: boolean;
}

/** A game's pieces, for the rules inside it. Null where rules are only words. */
export const RulePiecesContext = createContext<RulePiecesValue | null>(null);

/** Whether words name a piece, whose picture may still be loading. */
export function useNamesPiece(): (words: string) => boolean {
  const named = use(RulePiecesContext)?.named ?? [];
  return (words) => markPieces(words, named, new Set()) !== words;
}

/** Marks the pieces in one line, called on its words in order. Null where rules are only words. */
export function useMarkPieces(): (() => (words: string) => string) | null {
  const phrases = use(RulePiecesContext)?.phrases;
  if (!phrases) return null;
  return () => {
    const seen = new Set<number>();
    return (words) => markPieces(words, phrases, seen);
  };
}
