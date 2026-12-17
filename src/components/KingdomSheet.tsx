import { useState } from 'react';
import { KINGDOM_SIZE, pickedIn, setsFor } from '../utils/kingdomCards';
import { FilterIcon } from './Icons';
import KingdomPicker from './KingdomPicker';
import SheetFrame from './SheetFrame';
import { sheetMainClass } from './formClasses';

/** Dominion's Choose Kingdom cards pop-up on the setup card: the Kingdom picker in the shared sheet. */
export default function KingdomSheet({
  picked,
  onChange,
  expansion,
  onClose,
}: {
  picked: string[];
  expansion: boolean;
  onChange: (picked: string[]) => void;
  onClose: () => void;
}) {
  const [only, setOnly] = useState(false);
  const count = pickedIn(picked, setsFor(expansion));
  return (
    <SheetFrame
      title="Kingdom cards"
      size="xl"
      onClose={onClose}
      aside={
        <>
          <span role="status" className="sr-only">
            {count} of {KINGDOM_SIZE} chosen
          </span>
          <button
            type="button"
            aria-pressed={only}
            onClick={() => setOnly(!only)}
            className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[14px] leading-none font-medium before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${only ? 'border-blue/70 bg-blue-bg text-blue' : 'border-border text-text2'}`}
          >
            <span className="sr-only">Show only chosen cards,</span>{' '}
            <span>
              {count} of {KINGDOM_SIZE}
            </span>
            <FilterIcon />
          </button>
        </>
      }
      footer={
        <button type="button" className={sheetMainClass} onClick={onClose}>
          Done
        </button>
      }
    >
      <KingdomPicker picked={picked} onChange={onChange} expansion={expansion} onlyChosen={only} />
    </SheetFrame>
  );
}
