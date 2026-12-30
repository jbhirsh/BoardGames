import Notice from './Notice';
import { SheetClose } from './SheetFrame';

/** A vote that didn't save, with Try again. */
export function VoteFailedNotice({ onRetry, className = '' }: { onRetry: () => void; className?: string }) {
  return (
    <Notice tone="error" action={{ label: 'Try again', onClick: onRetry }} className={className}>
      That vote didn't save, so it was undone.
    </Notice>
  );
}

/**
 * What went wrong with wishlist votes, one line each with Try again. `floating` holds a failed
 * vote's line at the top, above a pop-up. The vote may have been cast there or far down the list.
 */
export default function VoteNotices({
  loadFailed,
  onReload,
  failed,
  onRetry,
  onDismiss,
  floating = false,
}: {
  loadFailed: boolean;
  onReload: () => void;
  failed: boolean;
  onRetry: () => void;
  /** The floating line's ✕: it covers the page, so it can be put away. */
  onDismiss?: () => void;
  floating?: boolean;
}) {
  const vote = failed && <VoteFailedNotice onRetry={onRetry} className={floating ? 'pr-12' : ''} />;
  return (
    <>
      {loadFailed && (
        <Notice tone="error" action={{ label: 'Try again', onClick: onReload }} className="my-3">
          Votes didn't load.
        </Notice>
      )}
      {floating ? (
        vote && (
          <div className="fixed inset-x-gutter top-[calc(env(safe-area-inset-top,0px)+8px)] z-1100 mx-auto max-w-120 rounded-control shadow-(--shadow-md)">
            {vote}
            <SheetClose label="Dismiss" onClick={() => onDismiss?.()} className="absolute top-2 right-2" />
          </div>
        )
      ) : (
        <div className="mt-3 empty:hidden">{vote}</div>
      )}
    </>
  );
}
