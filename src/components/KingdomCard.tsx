import type { KingdomCardInfo } from '../utils/kingdomCards';

/** The corners of a Kingdom card, at any size. */
export const cardCornerClass = 'rounded-[5.5%/3.5%]';

/**
 * A whole Kingdom card, 600 by 936, or its name and cost until its picture is in. The picture is
 * only to look at: a press never saves or opens it. `words` says what the card does.
 */
export default function KingdomCard({
  card,
  picture,
  words,
}: {
  card: KingdomCardInfo;
  picture: string | undefined;
  words?: boolean;
}) {
  return (
    <span aria-hidden={!words} className={`block aspect-600/936 w-full ${cardCornerClass}`}>
      {picture ? (
        <img
          src={picture}
          alt=""
          draggable={false}
          className="pointer-events-none block size-full select-none [-webkit-touch-callout:none]"
        />
      ) : (
        <span
          className={`flex size-full flex-col items-center gap-3 overflow-hidden rounded-[inherit] border border-border2 bg-bg3 text-center text-text ${words ? 'p-5 text-[16px]' : 'px-1 py-2 text-[12px] leading-4'}`}
        >
          <span className="w-full font-semibold wrap-break-word">{card.title}</span>
          <span className="text-text2">Costs {card.cost}</span>
          {words && card.does.map((line) => <span key={line}>{line}</span>)}
        </span>
      )}
      {words && picture && <span className="sr-only">{card.does.join('. ')}</span>}
    </span>
  );
}
