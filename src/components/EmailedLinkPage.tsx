import type { ReactNode } from 'react';
import { pageHeaderClass, pageTitleClass } from './sharedClasses';
import { signInPanelClass } from './signInClasses';

/**
 * The page emailed links open: heading and panel (≤440px) under the back
 * link. Its link had a token, so no indexing or referrer.
 */
export default function EmailedLinkPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <title>{`${title} · The Game Room`}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <header className={pageHeaderClass}>
        <h1 className={`${pageTitleClass} mx-auto max-w-110`}>{title}</h1>
      </header>
      <div className={`${signInPanelClass} mx-auto`} role="group" aria-label={title}>
        {children}
      </div>
    </>
  );
}
