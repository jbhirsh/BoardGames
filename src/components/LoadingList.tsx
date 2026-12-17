import { cardGridClass } from './sharedClasses';

// A list while the games query is out (a first visit: a later one has the
// service worker's last answer at once), pulsing grey as the routes'
// fallback does, and named for a screen reader, which hears it is busy.

/** Grey cards in the grid: the collection's or the wishlist's. */
export function LoadingCards({ label }: { label: string }) {
  return (
    <div className={cardGridClass} role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="mt-4 h-56 animate-pulse rounded-panel border border-border bg-bg2" />
      ))}
    </div>
  );
}

/** Grey rows, for a list: the collection's table, or a phone's lines. */
export function LoadingRows({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-control bg-bg2" />
      ))}
    </div>
  );
}
