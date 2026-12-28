import { use, type ReactNode } from 'react';
import { CardPicturesContext, useCardPicture } from '../context/cardPicturesValue';
import { useKingdomPictures } from '../hooks/useKingdomPictures';

/** Dominion's card pictures, small and only to know a card by. None opens larger or saves from a press. */

const SIZES = { tile: 'h-11.25 w-16 rounded-[6px]', line: 'h-7.75 w-11 rounded-[4px]' } as const;

/** One picture, or its space while it loads (null). */
function CardPicture({ src, size }: { src: string | null; size: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden="true"
      className={`block flex-none bg-bg3 bg-cover bg-center dark:brightness-90 ${SIZES[size]}`}
      style={src ? { backgroundImage: `url("${src}")` } : undefined}
    />
  );
}

/** Whose pictures they are, shown wherever they are. */
export function CardCredit({ className = '' }: { className?: string }) {
  return (
    <p className={`text-center text-[12px] leading-4 text-balance text-text2 ${className}`}>
      Unofficial fan site, not affiliated with Rio Grande Games. Dominion © Rio Grande Games
    </p>
  );
}

/** Words with the picture of the card they name before them, inside CardPictures. */
export function WithCard({ name, children }: { name: string | undefined; children: ReactNode }) {
  const src = useCardPicture(name);
  if (src === undefined) return children;
  return (
    <span className="flex items-center gap-2.5">
      <CardPicture src={src} size="line" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** The credit right under a list of cards, where its rules are too long for one at their foot. */
export function ListCredit() {
  return use(CardPicturesContext)?.long ? <CardCredit className="mt-2 mb-1" /> : null;
}

function Pictured({ long, children }: { long: boolean; children: ReactNode }) {
  const pictures = useKingdomPictures(false);
  return (
    <CardPicturesContext value={{ pictures, long }}>
      {children}
      {!long && <CardCredit className="border-t border-border px-4 py-3" />}
    </CardPicturesContext>
  );
}

/** A card of rules: Dominion's show the pictures of the cards they list, and the credit. */
export default function CardPictures({
  game,
  long = false,
  children,
}: {
  game: string | undefined;
  /** The credit goes under each list of cards, not at the foot. */
  long?: boolean;
  children: ReactNode;
}) {
  return game === 'dominion' ? <Pictured long={long}>{children}</Pictured> : children;
}
