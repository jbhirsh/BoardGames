import { useEffect, useMemo } from 'react';
import { isChunkLoadError, mayReload, reloadOnce } from '../utils/chunkReload';
import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import * as Sentry from '../client/sentry';
import { heroClass, heroSubClass, heroTitleClass } from './heroClasses';
import { pickButtonClass } from './sharedClasses';

interface Props {
  title?: string;
  message?: string;
}

/**
 * The not-found page, hero-style; on phones centered vertically,
 * left-aligned. A caller's title names the tab; the playful default gets a
 * plain one.
 */
export default function NotFoundPage({
  title,
  message = "There's nothing at this address. The link may be old, or it has a typo.",
}: Props) {
  return (
    <div className={`${heroClass} flex min-h-svh flex-col justify-center max-sm:content-center`}>
      <title>{`${title ?? 'Page not found'} · The Game Room`}</title>
      {/* The SPA answers every path with 200, so keep these pages out of search. */}
      <meta name="robots" content="noindex" />
      <h1 className={heroTitleClass}>{title ?? 'This box is empty'}</h1>
      <p className={heroSubClass}>{message}</p>
      <div className="relative flex flex-wrap justify-center gap-3 max-sm:col-span-full max-sm:mt-6 max-sm:justify-start">
        <Link
          data-lint-ok="thumb-zone: kept as it is. Jess replied Approved to this exception (jbhirsh/ci#399)"
          to="/"
          className={`${pickButtonClass} h-12 gap-2 rounded-xl px-6 text-[14px]`}
        >
          Browse the collection
        </Link>
      </div>
    </div>
  );
}

// Where a reload for code that won't load is counted.
const SESSION = () => window.sessionStorage;

/**
 * The route error page: 404 responses read not found; others go to Sentry.
 * Unloadable code (deploy, offline) reloads once first (chunkReload.ts).
 */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const reloading = useMemo(() => isChunkLoadError(error) && mayReload(SESSION), [error]);
  useEffect(() => {
    if (reloading) reloadOnce(SESSION, () => window.location.reload());
    else if (!notFound) Sentry.captureException(error);
  }, [error, notFound, reloading]);

  if (reloading) return null;
  return notFound ? (
    <NotFoundPage />
  ) : (
    <NotFoundPage
      title="Something went wrong"
      message="This page hit a snag. Try reloading, or head back to the collection."
    />
  );
}
