import { panelClass } from './statsParts';
import LogPlayButton from './LogPlayButton';

/** Play stats with nothing logged: what to do, and the button that does it. */
export default function NoPlaysYet({ onLog }: { onLog: () => void }) {
  return (
    <section aria-label="No plays yet" className={`${panelClass} p-4.5 text-center sm:col-span-2`}>
      <h2 className="text-[16px] font-semibold text-dark">Your first play starts the count</h2>
      <p className="mt-1 text-[14px] text-text2">
        Log a game when the box goes back on the shelf, and see who wins here.
      </p>
      <LogPlayButton onLog={onLog} />
    </section>
  );
}
