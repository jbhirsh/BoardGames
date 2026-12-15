import Notice from './Notice';

/** What an edit-sheet row says under itself: a note (info) and what went wrong (error), each only when there is one. */
export default function RowNotices({ note, error }: { note?: string | null; error?: string | null }) {
  return (
    <>
      {note && (
        <div className="px-3 pb-3">
          <Notice tone="info">{note}</Notice>
        </div>
      )}
      {error && (
        <div className="px-3 pb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </>
  );
}
