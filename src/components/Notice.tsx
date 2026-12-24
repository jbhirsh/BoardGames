import type { ReactNode } from 'react';
import { ErrorIcon, InfoIcon, WarningIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';

export type NoticeTone = 'info' | 'warning' | 'error';

const ICONS: Record<NoticeTone, () => ReactNode> = { info: InfoIcon, warning: WarningIcon, error: ErrorIcon };
const toneClasses: Record<NoticeTone, string> = {
  info: 'border-info-border bg-info-bg text-info-fg',
  warning: 'border-warn-border bg-warn-bg text-warn-fg',
  error: 'border-danger-border bg-danger-bg text-danger-fg',
};

/**
 * The one-line message: tone color and icon (not color alone), optional action. Polite, or at once for errors; `live`
 * false defers to an outer region. Use it, not one-off boxes (noticeTokens.test.ts).
 */
export default function Notice({
  tone,
  children,
  action,
  live = true,
  className = '',
}: {
  tone: NoticeTone;
  children: ReactNode;
  action?: { label: string; onClick: () => void };
  live?: boolean;
  /** Its margin, where it sits. */
  className?: string;
}) {
  const Icon = ICONS[tone];
  let role: 'alert' | 'status' | undefined;
  if (live) role = tone === 'error' ? 'alert' : 'status';
  return (
    <div
      className={`notice @container notice-${tone} rounded-control border px-3 py-2.5 text-[14px] leading-[1.45] ${toneClasses[tone]} ${className}`}
      role={role}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div
          className={`flex min-w-0 grow-100 basis-0 items-center gap-3 ${action ? '@max-[28rem]:justify-center' : ''}`}
        >
          <span className="flex flex-none">
            <Icon />
          </span>
          <span className={`notice-text min-w-0 ${action ? '@max-[28rem]:text-center' : ''}`}>{children}</span>
        </div>
        {action && (
          <button
            type="button"
            className={`flex-none cursor-pointer rounded-[999px] border border-current px-3 py-1.5 text-center font-semibold hover:bg-current/10 @max-[28rem]:grow @max-[28rem]:basis-full ${tapTargetClass}`}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}
