import { Suspense, use, useEffect, useRef } from 'react';
import { HelperRaiseContext } from '../context/helperFrameValue';
import { useWakeLock } from '../hooks/useWakeLock';
import { lazyPage } from '../lazyPage';
import { FoldLoading, FullPageLink, ShowInTab } from './HelperFold';

// Its own lazy copy, as the calculator's: the picker stays out of the page's first script.
const GamePicker = lazyPage(() => import('./GamePicker'));

/** The history state that reopens the picker when Back returns to the rules from the full page. */
export const REOPEN_PICK = 'pick';

/**
 * Pick a player inside the Rule Helper (#912), under the setup step that asks for it. Its arrows
 * open the full page. On a phone, opening it raises the dock.
 */
export default function HelperPicker({ to, state }: { to: string; state: unknown }) {
  const card = useRef<HTMLElement>(null);
  const raise = use(HelperRaiseContext);
  useWakeLock(true);
  useEffect(() => {
    raise();
  }, [raise]);
  const { pathname, searchParams } = new URL(to, window.location.origin);
  const [, , slug = ''] = pathname.split('/');
  const part = searchParams.get('game') ?? undefined;
  return (
    <section
      ref={card}
      aria-label="Pick a player"
      className="mx-4 mb-3 overflow-hidden rounded-control border border-border bg-surface"
    >
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-border pr-2.5 pl-4">
        <h2 className="text-[16px] font-semibold text-text">Pick a player</h2>
        <FullPageLink to={to} state={state} reopen={REOPEN_PICK} label="Open the full Pick a player page" />
      </div>
      <div className="flex flex-col gap-3 p-3 [--above:160px] [--row-min:34px]">
        <Suspense fallback={<FoldLoading>Loading Pick a player…</FoldLoading>}>
          <GamePicker slug={slug} part={part} />
          <ShowInTab card={card} />
        </Suspense>
      </div>
    </section>
  );
}
