import { useState } from 'react';
import { CRAWLERS, MAX_UPGRADE_GOLD, ONCE_BENEFITS, UPGRADE_BENEFITS } from '../data/campaignSheet';
import { playing, spendableXp, type Campaign } from '../utils/campaignSheet';
import { Chip, Line } from './CampaignParts';
import SheetFrame from './SheetFrame';
import Stepper from './Stepper';
import { noteClass, wideNextClass } from './scorePadClasses';
import { choiceChipClass } from './sharedClasses';

const doneButton = (onClick: () => void) => (
  <button type="button" className={wideNextClass} onClick={onClick}>
    Done
  </button>
);

/**
 * Benefits: the XP left to spend, then (a crawler at a time with two) the
 * once-only benefits as buttons that show their cost, and the two upgrade
 * benefits as a count with a button that asks the upgrade's gold cost.
 */
export function BenefitsSheet({
  campaign,
  who,
  onWho,
  onToggleOnce,
  onUndoUpgrade,
  onAddUpgrade,
  onClose,
}: {
  campaign: Campaign;
  who: number;
  onWho: (who: number) => void;
  onToggleOnce: (who: number, benefit: number) => void;
  onUndoUpgrade: (who: number, benefit: number) => void;
  /** Opens the sheet that asks the gold cost. */
  onAddUpgrade: (benefit: number) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="Benefits" onClose={onClose} footer={doneButton(onClose)}>
      <div className="flex flex-col gap-3">
        <Line label="Spendable XP">
          <span className="text-[16px] font-semibold text-blue">{spendableXp(campaign)}</span>
        </Line>
        {campaign.two && (
          <div className="flex gap-3" role="group" aria-label="Crawler">
            {playing(campaign).map((i) => (
              <Chip key={i} className="flex-1" on={who === i} onClick={() => onWho(i)}>
                {CRAWLERS[i].name}
              </Chip>
            ))}
          </div>
        )}
        {ONCE_BENEFITS.map((benefit, i) => {
          const bought = campaign.once[who][i];
          return (
            <div key={benefit.name} className="flex min-h-14 items-center justify-between gap-3 text-[14px] text-text">
              <span className="min-w-0 flex-1">{benefit.name}</span>
              <Chip
                on={bought}
                locked={!bought && benefit.xp > spendableXp(campaign)}
                onClick={() => onToggleOnce(who, i)}
                label={`${benefit.name}, ${benefit.xp} XP`}
                className="w-28"
              >
                <span className="whitespace-nowrap">
                  {bought ? '✓' : '+'} {benefit.xp} XP
                </span>
              </Chip>
            </div>
          );
        })}
        <div className={`${noteClass} py-1 text-center`}>Upgrades cost the upgrade’s gold cost plus the extra XP.</div>
        {UPGRADE_BENEFITS.map((benefit, i) => {
          const count = campaign.upgrades.filter((u) => u.who === who && u.benefit === i).length;
          return (
            <div key={benefit.name} className="flex flex-col gap-2 py-2 text-[14px] text-text">
              <span>{benefit.name}</span>
              <span className="flex items-center justify-between gap-2">
                <Stepper
                  value={String(count)}
                  label={`${benefit.name}, kept`}
                  onLess={count > 0 ? () => onUndoUpgrade(who, i) : undefined}
                />
                <button
                  type="button"
                  className={`${choiceChipClass} w-36 whitespace-nowrap`}
                  onClick={() => onAddUpgrade(i)}
                >
                  + gold + {benefit.extra} XP
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </SheetFrame>
  );
}

/** Asks an upgrade's gold cost, so its XP cost (gold plus the benefit's extra) can be taken off. */
export function UpgradeGoldSheet({
  benefit,
  onAdd,
  onClose,
}: {
  benefit: number;
  onAdd: (gold: number) => void;
  onClose: () => void;
}) {
  const [gold, setGold] = useState(2);
  const cost = gold + UPGRADE_BENEFITS[benefit].extra;
  return (
    <SheetFrame
      title="Upgrade’s gold cost"
      onClose={onClose}
      footer={
        <button type="button" className={wideNextClass} onClick={() => onAdd(gold)}>
          Keep it for {cost} XP
        </button>
      }
    >
      <div className="flex flex-col items-center gap-3">
        <Stepper
          large
          value={String(gold)}
          label="gold cost"
          onLess={gold > 0 ? () => setGold(gold - 1) : undefined}
          onMore={gold < MAX_UPGRADE_GOLD ? () => setGold(gold + 1) : undefined}
        />
        <div className={`${noteClass} text-center`}>{UPGRADE_BENEFITS[benefit].name}</div>
      </div>
    </SheetFrame>
  );
}
