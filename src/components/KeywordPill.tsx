import { KW } from '../data/keywords';
import type { KeywordId } from '../data/types';
import { KeywordIcon } from './KeywordIcon';
import { pillShapeClass, pillTapBorderedClass } from './sharedClasses';
import { must } from '../../shared/must.ts';

interface Props {
  keyword: KeywordId;
  active?: boolean;
  onClick?: () => void;
  /** A list row's smaller pill, with room around it in the tags column. */
  small?: boolean;
  /** A tile: the icon above the name, as the filter's keyword tiles have it. */
  stacked?: boolean;
  /** A row's 20px keyword pill: filters; its tap area reaches 32px, line above opens the pop-up. */
  tiny?: boolean;
}

const pillLabelClass = `kw-pill inline-flex w-max max-w-32 shrink-0 grow-0 items-center justify-center gap-1 ${pillShapeClass} text-center select-none`;

const pillBaseClass = `${pillLabelClass} cursor-pointer [transition:background_0.13s,color_0.13s,border-color_0.13s,transform_0.12s] can-hover:hover:transform-[scale(1.05)] ${pillTapBorderedClass}`;

const tinyClass =
  "kw-pill relative inline-flex h-6 w-max max-w-32 shrink-0 items-center justify-center gap-1 rounded-md border px-1.75 text-center whitespace-nowrap select-none before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] max-sm:before:-inset-y-3";

export default function KeywordPill({ keyword, active, onClick, small = false, stacked = false, tiny = false }: Props) {
  const interactive = typeof onClick === 'function';
  return (
    <span
      className={`${tiny ? (interactive ? `${tinyClass} cursor-pointer` : tinyClass) : interactive ? pillBaseClass : pillLabelClass} ${stacked ? 'my-0 flex-col gap-0 rounded-lg px-1 pt-[4.5px] pb-[3.5px] leading-tight' : ''} ${small ? 'my-0.5 mr-0.5 text-[12px]' : tiny ? 'text-[12px] sm:text-[14px]' : 'text-[12px]'} ${active ? 'lit border-blue-tint/35 bg-blue-bg font-medium text-blue' : `border-tag-border bg-transparent text-text2${interactive ? ' can-hover:hover:border-blue-tint/25 can-hover:hover:bg-blue-bg can-hover:hover:text-blue' : ''}`}`}
      onClick={
        interactive
          ? (e) => {
              e.stopPropagation();
              must(onClick)();
            }
          : undefined
      }
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? Boolean(active) : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                must(onClick)();
              }
            }
          : undefined
      }
    >
      <KeywordIcon keyword={keyword} className={stacked ? 'size-3.5 shrink-0' : 'size-3 shrink-0'} />
      {KW[keyword]}
    </span>
  );
}

/** "Expansion": the keyword a game that needs a base game carries, first among its pills. */
export function ExpansionPill() {
  return (
    <span className={`${pillLabelClass} border-tag-border bg-transparent text-[12px] text-text2`}>
      <KeywordIcon keyword="deck-building" className="size-3 shrink-0" />
      Expansion
    </span>
  );
}
