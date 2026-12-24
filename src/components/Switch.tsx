/** An on/off switch: 40 by 24 to look at, with a 44px tap area around it. */
export default function Switch({
  checked,
  labelledBy,
  onChange,
}: {
  checked: boolean;
  /** The id of the words naming it. */
  labelledBy: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 flex-none cursor-pointer rounded-full after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${checked ? 'bg-blue-fill' : 'bg-field'}`}
    >
      <span
        className={`absolute top-0.5 size-5 rounded-full bg-on-fill [transition:left_0.15s] ${checked ? 'left-4.5' : 'left-0.5'}`}
      />
    </button>
  );
}
