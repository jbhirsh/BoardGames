interface Props<K extends string> {
  items: readonly (readonly [key: K, label: string])[];
  value: K;
  onChange: (key: K) => void;
  /** Names the group. */
  label: string;
}

/** A page's own choice between a few views (the stats' months, the shelf's order), 44px high across the page. */
export default function WideSwitch<K extends string>({ items, value, onChange, label }: Props<K>) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-bg3 p-0.5">
      {items.map(([key, words]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={`min-h-11 min-w-0 flex-1 cursor-pointer rounded-control px-1 text-[14px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${key === value ? 'bg-surface font-semibold shadow-(--shadow-sm) dark:bg-border2' : ''}`}
        >
          {words}
        </button>
      ))}
    </div>
  );
}
