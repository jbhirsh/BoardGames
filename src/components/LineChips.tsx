import type { Cite } from '../data/setupTypes';
import ChipColumn from './ChipColumn';
import PageChip from './PageChip';

/**
 * The page chips of one Rule Helper line (Game end and How to play): a chip for
 * each cited page, in a column that folds, and nothing for a line with no
 * cites. The Setup card draws its own, as it looks up a rulebook per cite.
 */
export default function LineChips({
  cites,
  pdf,
  label,
  readerFailed,
  onOpen,
}: {
  cites: readonly Cite[];
  pdf: string;
  /** The rulebook's name, for each chip's label. */
  label: string;
  readerFailed: boolean;
  onOpen: (cite: Cite) => void;
}) {
  if (cites.length === 0) return null;
  return (
    <ChipColumn>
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
