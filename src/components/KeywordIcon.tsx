import type { DurationFilter, KeywordId } from '../data/types';
import { KEYWORD_ICON_PATHS, TIME_ICON_PATHS } from './keywordIconPaths';

interface Props {
  className?: string;
}

function Svg({ markup, className }: Props & { markup: string }) {
  // The markup is one of our own static strings (keywordIconPaths.ts), never data.
  return (
    <svg
      className={className ?? 'size-4.5 shrink-0'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

/** A keyword's own icon. */
export function KeywordIcon({ keyword, className }: Props & { keyword: KeywordId }) {
  return <Svg markup={KEYWORD_ICON_PATHS[keyword]} className={className} />;
}

/** The icon of a time option: an infinity for any length, a pie for a budget. */
function TimeIcon({ name, className }: Props & { name: keyof typeof TIME_ICON_PATHS }) {
  return <Svg markup={TIME_ICON_PATHS[name]} className={className} />;
}

const TIME_ICON_OF: Record<DurationFilter, keyof typeof TIME_ICON_PATHS> = {
  all: 'infinity',
  15: 'pie-15',
  30: 'pie-30',
  60: 'pie-60',
};

/** The icon of a duration filter's value. */
export function TimeOptionIcon({ value, className }: Props & { value: DurationFilter }) {
  return <TimeIcon name={TIME_ICON_OF[value]} className={className} />;
}
