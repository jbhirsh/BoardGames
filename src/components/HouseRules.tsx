import type { Game } from '../data/types';

/** The owner's house rules for a game, folded away above its rulebook. */
export default function HouseRules({ rules }: { rules: NonNullable<Game['houseRules']> }) {
  return (
    // Folded so the rulebook stays in view; the count says it's there.
    <details className="group/rules mb-4 rounded-control border border-border bg-surface">
      {/* The browser's own triangle hidden (Safari draws it with its own
                pseudo-element), and one drawn that turns when open. */}
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14px] font-semibold text-text after:ml-auto after:size-1.75 after:flex-none after:transform-[rotate(45deg)] after:border-r-2 after:border-b-2 after:border-text3 after:content-[''] after:[transition:transform_0.15s] group-open/rules:after:transform-[rotate(-135deg)] hover:text-blue focus-visible:rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&::-webkit-details-marker]:hidden">
        House rules{' '}
        <span className="rounded-control bg-bg3 px-1.75 py-px text-[12px] font-bold text-text2">
          {rules.length}
          <span className="sr-only"> rules</span>
        </span>
      </summary>
      <dl className="flex flex-col gap-3 px-4 pt-1 pb-4">
        {rules.map((r) => (
          <div key={r.name}>
            <dt className="mb-1 text-[14px] font-semibold text-text">{r.name}</dt>
            <dd className="text-[14px] leading-[1.6] text-text2">{r.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
