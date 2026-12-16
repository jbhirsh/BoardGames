import type { ReactNode } from 'react';

/** A row's state line with an icon before its words: the icon's centre is the line's centre, which for this font is the capitals' middle. */
export default function StatusLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-text2" role="status">
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
