import { Suspense, type ReactNode } from 'react';
import BackLink from './BackLink';
import RouteFallback from './RouteFallback';

/**
 * A game night poll's frame, full width as the home page is. The way home is top left, outside Suspense, as on
 * PageFrame.
 */
export default function PollFrame({ children }: { children: ReactNode }) {
  return (
    <div className="clip-wrap flex min-h-[calc(100svh-env(safe-area-inset-top,0px))] flex-col overflow-x-clip sm:block sm:min-h-0">
      {/* The hero's top colour, so the two read as one. */}
      <div className="bg-hero-top px-gutter pt-3.5 [&>.back-link]:mb-0">
        <BackLink label="The Game Room Home Page" />
      </div>
      <Suspense
        fallback={
          <div className="px-gutter pt-6">
            <RouteFallback title="Game night" art={false} />
          </div>
        }
      >
        {children}
      </Suspense>
    </div>
  );
}
