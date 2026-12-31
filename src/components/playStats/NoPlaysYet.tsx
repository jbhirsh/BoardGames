import { panelClass } from './statsParts';
import LogPlayButton from './LogPlayButton';

/** Play stats with nothing logged: for the owner, what to do and the button that does it. */
export default function NoPlaysYet({ onLog }: { onLog?: () => void }) {
  return (
    <section aria-label="No plays yet" className={`${panelClass} p-4.5 text-center max-sm:mt-4 sm:col-span-2`}>
      <h2 className="text-[16px] font-semibold text-dark">
        {onLog ? 'Your first play starts the count' : 'No plays yet'}
      </h2>
      {onLog && (
        <>
          <p className="mt-1 text-[14px] text-text2">
            Log a game when the box goes back on the shelf, and see who wins here.
          </p>
          <LogPlayButton onLog={onLog} quiet />
        </>
      )}
    </section>
  );
}
