import { statusAlert } from './editRowParts';

/** What is over a writing limit, under a line in the review sheet. The owner fixes it or keeps it. */
export default function LongNotes({ notes }: { notes: readonly string[] }) {
  return notes.map((note, i) => (
    // the mark stays by the first line of a note that wraps
    <span key={note} className={`flex gap-1.5 text-[12px] leading-4 text-warn-fg [&>svg]:mt-px ${i > 0 ? 'mt-1' : ''}`}>
      {statusAlert}
      {note}
    </span>
  ));
}
