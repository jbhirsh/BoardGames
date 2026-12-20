import type { ReactNode } from 'react';

const TONES = { plain: 'text-text2', ok: 'text-ok-fg', warn: 'text-warn-fg' };

/**
 * A line of state with an icon before its words (a row's, a part's): the
 * icon's centre is the line's centre, which for this font is the capitals'
 * middle, and the words wrap rather than cut short when text is made larger
 * or the screen is narrow. `tone` colours the words (and an icon that
 * takes the text's colour); `live` is the row's `role="status"`, left off
 * where the line sits in a button.
 */
export default function StatusLine({
  icon,
  children,
  tone = 'plain',
  live = true,
}: {
  icon: ReactNode;
  children: ReactNode;
  tone?: keyof typeof TONES;
  live?: boolean;
}) {
  return (
    <span className={`flex items-center gap-2 text-[12px] ${TONES[tone]}`} role={live ? 'status' : undefined}>
      {icon}
      <span className="min-w-0 wrap-break-word">{children}</span>
    </span>
  );
}
