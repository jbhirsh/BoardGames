import type { ReactNode } from 'react';

const TONES = { plain: 'text-text2', ok: 'text-ok-fg', warn: 'text-warn-fg' };

/**
 * A state line with an icon centered on the capitals' middle. Words wrap, not truncate. `tone`
 * colors words; `live` sets `role="status"`, omitted inside buttons.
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
