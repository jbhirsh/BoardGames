/**
 * An arrow at the screen's right edge, after a page ref in the Rule Helper opened another rulebook. It goes back to
 * where the ref was tapped, and then goes away.
 */
export default function ReturnButton({ onReturn }: { onReturn: () => void }) {
  return (
    <button
      type="button"
      aria-label="Back to where you were in the Rule Helper"
      onClick={onReturn}
      className="fixed top-3/5 right-3 z-40 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-blue-tint/40 bg-surface text-blue shadow-(--shadow-md) hover:bg-bg3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-5">
        <path
          d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
