import type { ReactNode } from 'react';

const TONES = { plain: 'text-text2', ok: 'text-ok-fg', warn: 'text-warn-fg' };

/**
 * A line of state with an icon before its words (a row's, a part's): the
 * icon's centre is the line's centre, which for this font is the capitals'
 * middle, and the words truncate. `tone` colours the words (and an icon that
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
    <span className={`flex items-center gap-1.5 text-[12px] ${TONES[tone]}`} role={live ? 'status' : undefined}>
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
