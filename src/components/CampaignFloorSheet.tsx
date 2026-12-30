import { useState, type ReactNode } from 'react';
import { ACHIEVEMENTS, BOSS_HEADING, BOSSES, type XpItem } from '../data/campaignSheet';
import { floorScore, type Campaign, type FloorRecord } from '../utils/campaignSheet';
import { Chip, SheetSection } from './CampaignParts';
import SheetFrame from './SheetFrame';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { noteClass, wideNextClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

/** A thing to tick for XP: its name and a "+ n XP" button that becomes a check. */
function XpRow({ item, on, locked, onToggle }: { item: XpItem; on: boolean; locked: boolean; onToggle: () => void }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 text-[14px] text-text">
      <span className="min-w-0 flex-1">{item.name}</span>
      <Chip on={on} locked={locked} onClick={onToggle} label={`${item.name}, ${item.xp} XP`} className="w-28">
        <span className="whitespace-nowrap">
          {on ? '✓' : '+'} {item.xp} XP
        </span>
      </Chip>
    </div>
  );
}

const toggled = (list: number[], i: number) => (list.includes(i) ? list.filter((t) => t !== i) : [...list, i]);

/**
 * One floor: cleared?, achievements and bosses to tick, and score. Defeat
 * shows cost and Repeat; cleared floors open read-only with Edit, answer
 * locked.
 */
export default function CampaignFloorSheet({
  campaign,
  floor,
  onRecord,
  onEdit,
  onClose,
}: {
  campaign: Campaign;
  floor: number;
  /** A floor tried: cleared or not, with what was ticked. */
  onRecord: (result: { cleared: boolean; ticks: number[]; bosses: number[] }) => void;
  /** A cleared floor edited. */
  onEdit: (ticks: number[], bosses: number[]) => void;
  onClose: () => void;
}) {
  const record = must(campaign.floors[floor]);
  const [answer, setAnswer] = useState<boolean | null>(record.done ? true : null);
  const [ticks, setTicks] = useState(record.ticks);
  const [bosses, setBosses] = useState(record.bosses);
  const [editing, setEditing] = useState(!record.done);

  // Ticks and the answer are kept only by the footer button, so leaving after a change asks first.
  const changed =
    answer !== (record.done ? true : null) ||
    JSON.stringify([ticks.toSorted(), bosses.toSorted()]) !==
      JSON.stringify([record.ticks.toSorted(), record.bosses.toSorted()]);
  const guard = useLeaveGuard(changed);

  const draft: FloorRecord = { ...record, done: answer === true, ticks, bosses };
  const gained = floorScore(draft, floor);
  // A defeat costs 3 on the spot: only the one being recorded, not the floor's earlier ones.
  const defeats = answer ? record.defeats : 1;
  const net = gained - 3 * defeats;
  const lost = answer === false;

  let footer: ReactNode;
  if (!editing) {
    footer = (
      <button type="button" className={wideNextClass} onClick={() => setEditing(true)}>
        Edit this floor
      </button>
    );
  } else if (answer !== null) {
    footer = (
      <button
        type="button"
        className={wideNextClass}
        onClick={() => {
          if (record.done) onEdit(ticks, bosses);
          else onRecord({ cleared: answer, ticks, bosses });
          onClose();
        }}
      >
        {lost ? `Repeat Floor ${floor + 1}` : 'Save floor'}
      </button>
    );
  }

  return (
    <>
      <SheetFrame title={`Floor ${floor + 1}`} onClose={() => guard.leave(onClose)} footer={footer}>
        <div className="flex flex-col gap-4">
          <div className="text-center text-[16px] font-semibold text-text">Did you clear the floor?</div>
          <div className="flex gap-3" role="group" aria-label="Did you clear the floor?">
            <Chip
              className="flex-1"
              on={answer === true}
              locked={record.done || !editing}
              onClick={() => setAnswer(true)}
            >
              Yes
            </Chip>
            <Chip
              className="flex-1"
              on={answer === false}
              locked={record.done || !editing}
              onClick={() => setAnswer(false)}
            >
              No
            </Chip>
          </div>
          {lost && (
            <div className={`${noteClass} text-center`}>
              You were defeated: this costs 3 points, and bosses and quests earn no XP. Achievements still count. Tap
              Repeat Floor {floor + 1} to try again.
            </div>
          )}
          {answer !== null && (
            <>
              <SheetSection title="Achievements">
                {must(ACHIEVEMENTS[floor]).map((item, i) => (
                  <XpRow
                    key={item.name}
                    item={item}
                    on={ticks.includes(i)}
                    locked={!editing}
                    onToggle={() => setTicks(toggled(ticks, i))}
                  />
                ))}
              </SheetSection>
              {answer && (
                <SheetSection title={must(BOSS_HEADING[floor])}>
                  {must(BOSSES[floor]).map((item, i) => (
                    <XpRow
                      key={item.name}
                      item={item}
                      on={bosses.includes(i)}
                      locked={!editing}
                      onToggle={() => setBosses(toggled(bosses, i))}
                    />
                  ))}
                </SheetSection>
              )}
              <div className="flex flex-col gap-1 border-t border-border pt-3 text-[14px] text-text">
                <div className="flex items-baseline justify-between">
                  <span>Floor score</span>
                  <span className="font-semibold">+{gained}</span>
                </div>
                {defeats > 0 && (
                  <div className="flex items-baseline justify-between">
                    <span>{defeats === 1 ? '1 defeat' : `${defeats} defeats`}</span>
                    <span className="font-semibold">−{3 * defeats}</span>
                  </div>
                )}
                {defeats > 0 && (
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-medium">This floor, net</span>
                    <span className="text-[22px] font-semibold text-blue">
                      {net < 0 ? '−' : '+'}
                      {Math.abs(net)}
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </SheetFrame>
      {guard.dialog}
    </>
  );
}
