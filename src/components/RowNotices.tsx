import Notice from './Notice';

/** An edit-sheet row's note (info) and error, each only when present. */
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
