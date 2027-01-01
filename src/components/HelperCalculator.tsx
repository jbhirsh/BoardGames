import { Suspense, use, useEffect, useId, useState } from 'react';
import { AuthProvider } from '../context/AuthContext';
import { HelperRaiseContext } from '../context/helperFrameValue';
import { useWakeLock } from '../hooks/useWakeLock';
import { lazyPage } from '../lazyPage';
import { FoldLoading, FullPageLink } from './HelperFold';
import { useReopened } from '../hooks/useReopened';
import { CalculatorIcon } from './Icons';

// Its own lazy copy: lazyPages.ts imports the rules page, so it can't be imported back.
const ScoreCalculatorPage = lazyPage(() => import('./ScoreCalculatorPage'));

/** The state that reopens the calculator when Back returns to the rules from the full page. */
const REOPEN = 'calculator';

/**
 * Game end's calculator (#912): a folded card that shows the game's score pad. Its arrows open the
 * full score page, and Back returns here with the card open. On a phone, opening it raises the dock.
 */
export default function HelperCalculator({ score }: { score: { to: string; state: unknown } }) {
  const [open, setOpen] = useState(useReopened(REOPEN));
  // The pad stays mounted once opened, so folding the card keeps its state.
  const [used, setUsed] = useState(open);
  const raise = use(HelperRaiseContext);
  const id = useId();
  useWakeLock(open);
  useEffect(() => {
    if (open) raise();
  }, [open, raise]);
  const toggle = () => {
    setOpen(!open);
    setUsed(true);
  };
  const [, , slug = '', part] = score.to.split('/');
  return (
    <section aria-label="Calculator" className="overflow-hidden rounded-control border border-border bg-surface">
      <div className="flex min-h-11 items-center gap-1 pr-2.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={toggle}
          className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 pl-4 text-left text-[16px] font-semibold text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        >
          <span className="grid size-5 place-items-center text-blue [&_svg]:size-5">
            <CalculatorIcon />
          </span>
          Calculator
        </button>
        <FullPageLink to={score.to} state={score.state} reopen={REOPEN} label="Open the full score page" />
        <span
          aria-hidden="true"
          onClick={toggle}
          className="grid h-11 w-6 cursor-pointer place-items-center text-text2"
        >
          <svg
            className={`size-5 ${open ? 'rotate-180' : ''}`}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 5.5l5 5 5-5" />
          </svg>
        </span>
      </div>
      <div id={id} hidden={!open} className="border-t border-border p-3">
        {used && (
          <Suspense fallback={<FoldLoading>Loading the calculator…</FoldLoading>}>
            {/* Remembered, as the score page is: the owner's plays are logged from here too. */}
            <AuthProvider remembered>
              <ScoreCalculatorPage at={{ slug, part }} />
            </AuthProvider>
          </Suspense>
        )}
      </div>
    </section>
  );
}
