import { KW } from '../data/keywords';
import type { KeywordId } from '../data/types';
import { KeywordIcon } from './KeywordIcon';
import { pillShapeClass, pillTapClass } from './sharedClasses';

interface Props {
  keyword: KeywordId;
  active?: boolean;
  onClick?: () => void;
  /** A list row's smaller pill, with room around it in the tags column. */
  small?: boolean;
  /** A tile: the icon above the name, as the filter's keyword tiles have it. */
  stacked?: boolean;
}

const pillBaseClass = `kw-pill inline-flex w-max max-w-32 shrink-0 grow-0 cursor-pointer items-center justify-center gap-1 ${pillShapeClass} text-center select-none [transition:background_0.13s,color_0.13s,border-color_0.13s,transform_0.12s] can-hover:hover:transform-[scale(1.05)] ${pillTapClass}`;

export default function KeywordPill({ keyword, active, onClick, small = false, stacked = false }: Props) {
  const interactive = typeof onClick === 'function';
  return (
    <span
      className={`${pillBaseClass} ${stacked ? 'my-0 flex-col gap-0 rounded-lg px-1 pt-[4.5px] pb-[3.5px] leading-tight' : ''} ${small ? 'my-0.5 mr-0.5 text-[12px]' : 'text-[12px]'} ${active ? 'lit border-blue-tint/35 bg-blue-bg font-medium text-blue' : 'border-border bg-bg2 text-text2 can-hover:hover:border-blue-tint/25 can-hover:hover:bg-blue-bg can-hover:hover:text-blue'}`}
      onClick={
        interactive
          ? (e) => {
              e.stopPropagation();
              onClick!();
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
                onClick!();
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
