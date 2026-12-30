interface Props {
  /** The day, YYYY-MM-DD. */
  value: string;
  /** The latest day it takes: a play can't be ahead of today. */
  today: string;
  onChange: (day: string) => void;
}

/** A play's date picker, unseen over the label that shows the day: the label is `relative` and names it. */
export default function PlayDateInput({ value, today, onChange }: Props) {
  return (
    <input
      type="date"
      className="absolute inset-0 size-full cursor-pointer opacity-0"
      value={value}
      max={today}
      required
      // Safari doesn't always open its picker for a tap on an invisible date input: ask for it.
      onClick={(e) => (e.currentTarget as Partial<HTMLInputElement>).showPicker?.()}
      // Cleared (a desktop date box's own clear), the play keeps its day.
      onChange={(e) => e.target.value && onChange(e.target.value)}
    />
  );
}
