import { KW } from '../data/keywords';
import type { KeywordId } from '../data/types';
import { KeywordIcon } from './KeywordIcon';
import { pillShapeClass, pillTapBorderedClass } from './sharedClasses';
import type { KeyboardEvent, MouseEvent } from 'react';

interface Props {
  keyword: KeywordId;
  active?: boolean;
  onClick: () => void;
  /** A list row's smaller pill, with room around it in the tags column. */
  small?: boolean;
  /** A tile: the icon above the name, as the filter's keyword tiles have it. */
  stacked?: boolean;
  /** A row's 20px keyword pill: filters; its tap area reaches 32px, line above opens the pop-up. */
  tiny?: boolean;
  /** A label, not a button: a keyword a poll was made with, which nothing turns off. */
  still?: boolean;
}

const pillLabelClass = `kw-pill inline-flex w-max max-w-32 shrink-0 grow-0 items-center justify-center gap-1 ${pillShapeClass} text-center select-none`;

const pillBaseClass = `${pillLabelClass} cursor-pointer [transition:background_0.13s,color_0.13s,border-color_0.13s,transform_0.12s] can-hover:hover:transform-[scale(1.05)] ${pillTapBorderedClass}`;

const tinyClass =
  "kw-pill relative inline-flex h-6 w-max max-w-32 shrink-0 items-center justify-center gap-1 rounded-md border px-1.75 text-center whitespace-nowrap select-none before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] max-sm:before:-inset-y-3";

/** The pill's classes: its shape by size, then its lit or resting colors. */
function pillClass({ tiny, small, stacked, active, still }: Props): string {
  const button = tiny ? `${tinyClass} cursor-pointer` : pillBaseClass;
  const shape = still ? (tiny ? tinyClass : pillLabelClass) : button;
  const layout = stacked ? 'my-0 flex-col gap-0 rounded-lg px-1 pt-[4.5px] pb-[3.5px] leading-tight' : '';
  const unsmall = tiny ? 'text-[12px] sm:text-[14px]' : 'text-[12px]';
  const size = small ? 'my-0.5 mr-0.5 text-[12px]' : unsmall;
  const colors = active
    ? 'lit border-blue-tint/35 bg-blue-bg font-medium text-blue'
    : 'border-tag-border bg-transparent text-text2 can-hover:hover:border-blue-tint/25 can-hover:hover:bg-blue-bg can-hover:hover:text-blue';
  return `${shape} ${layout} ${size} ${colors}`;
}

/** What makes a pill a button. */
function pressProps(onClick: () => void, active: boolean | undefined) {
  return {
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      onClick();
    },
    role: 'button',
    tabIndex: 0,
    'aria-pressed': Boolean(active),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      onClick();
    },
  };
}

export default function KeywordPill(props: Props) {
  const { keyword, active, onClick, stacked = false, still } = props;
  return (
    <span className={pillClass(props)} {...(still ? {} : pressProps(onClick, active))}>
      <KeywordIcon keyword={keyword} className={stacked ? 'size-3.5 shrink-0' : 'size-3 shrink-0'} />
      {KW[keyword]}
    </span>
  );
}
