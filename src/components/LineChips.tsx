import type { Cite } from '../data/setupTypes';
import ChipColumn from './ChipColumn';
import PageChip from './PageChip';

/**
 * A Rule Helper line's page chips (Game end, How to play), folding. Setup draws
 * its own, per-cite rulebooks.
 */
export default function LineChips({
  cites,
  pdf,
  label,
  readerFailed,
  onOpen,
  row,
}: {
  cites: readonly Cite[];
  pdf: string;
  /** The rulebook's name, for each chip's label. */
  label: string;
  readerFailed: boolean;
  onOpen: (cite: Cite) => void;
  /** Sit under the line rather than beside it. */
  row?: boolean;
}) {
  if (cites.length === 0) return null;
  return (
    <ChipColumn row={row}>
      {cites.map((c, i) => (
        <PageChip
          key={`${i} ${c.page}`}
          pdf={pdf}
          label={label}
          page={c.page}
          endPage={c.endPage}
          readerFailed={readerFailed}
          onOpen={() => onOpen(c)}
        />
      ))}
    </ChipColumn>
  );
}
