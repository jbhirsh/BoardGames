import { useEffect, useState } from 'react';
import { statusCheck } from './editRowParts';

/** How long the line reads as loading before it reads as done. */
const LOADING_MS = 1400;

/**
 * The chat's line saying what it reads (chatScope): spinning as if loading, then done with a check. Nothing is
 * loading, as the rulebooks go to the model with the question. It only pictures the reading.
 */
export default function ReadingLine({ scope }: { scope: string }) {
  // Reduced motion reads it as done at once.
  const [done, setDone] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const timer = setTimeout(() => setDone(true), LOADING_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="rules-chat-scope flex items-center gap-2.5 text-[14px] text-text2" aria-live="polite">
      {done ? (
        statusCheck
      ) : (
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="-mx-0.5 size-3.5 flex-none animate-spin">
          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
          <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      <span>{done ? scope.replace(/^Reading/, 'Read').replace(/…$/, '') : scope}</span>
    </p>
  );
}
