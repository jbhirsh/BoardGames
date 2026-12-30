import { CLASSES, CRAWLERS, RACES } from '../data/campaignSheet';
import { racesOpen, startingStats, type Campaign } from '../utils/campaignSheet';
import { Chip, Row, SheetSection, StatIcon } from './CampaignParts';
import { tallChipClass } from './campaignClasses';
import SheetFrame from './SheetFrame';
import { noteClass, wideNextClass } from './scorePadClasses';
import { must } from '../../shared/must.ts';

const doneButton = (onClick: () => void) => (
  <button type="button" className={wideNextClass} onClick={onClick}>
    Done
  </button>
);

/** A crawler's page: race and class (from Floor 2 on), starting health, mana and gold, and their starting cards. */
export function CrawlerSheet({
  campaign,
  who,
  onOpen,
  onClose,
}: {
  campaign: Campaign;
  who: number;
  onOpen: (sheet: 'race' | 'class') => void;
  onClose: () => void;
}) {
  const crawler = must(campaign.crawlers[who]);
  const open = racesOpen(campaign);
  const stats = startingStats(crawler);
  const values = [stats.health, stats.mana, stats.gold];
  return (
    <SheetFrame title={must(CRAWLERS[who]).name} onClose={onClose} footer={doneButton(onClose)}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col">
          <Row
            label="Race"
            locked={!open}
            value={!open ? 'After Floor 2' : crawler.race < 0 ? 'Choose' : must(RACES[crawler.race]).name}
            onClick={() => onOpen('race')}
          />
          <Row
            label="Class"
            locked={!open}
            value={!open ? 'After Floor 2' : crawler.cls < 0 ? 'Choose' : must(CLASSES[crawler.cls]).name}
            onClick={() => onOpen('class')}
          />
        </div>
        <div className={`${noteClass} text-center`}>
          {!open
            ? 'Race and class come with the Floor 2 reward.'
            : crawler.race < 0
              ? 'Set by your race card. 10, 2 and 3 until you choose one.'
              : `Set by the ${must(RACES[crawler.race]).name} card.`}
        </div>
        <div className="flex flex-col gap-1">
          {(['Health', 'Mana', 'Gold'] as const).map((label, i) => (
            <div key={label} className="flex min-h-11 items-center justify-between text-[14px] text-text">
              <span className="flex items-center gap-2">
                <StatIcon kind={i as 0 | 1 | 2} className="size-6" />
                Starting {label.toLowerCase()}
              </span>
              <span className="text-[16px] font-semibold">{values[i]}</span>
            </div>
          ))}
        </div>
        <SheetSection title="Starting cards">
          {must(CRAWLERS[who]).startingCards.map((card) => (
            <div key={card} className="flex min-h-11 items-center text-[14px] text-text">
              {card}
            </div>
          ))}
        </SheetSection>
      </div>
    </SheetFrame>
  );
}

/** The 8 races with their health, mana, gold and setup changes. */
export function RaceSheet({
  chosen,
  onChoose,
  onClose,
}: {
  chosen: number;
  onChoose: (race: number) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="Race" onClose={onClose} footer={doneButton(onClose)}>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[1fr_44px_44px_44px] items-center gap-1 px-3" aria-hidden="true">
          <span />
          {([0, 1, 2] as const).map((k) => (
            <span key={k} className="justify-self-center">
              <StatIcon kind={k} className="size-6" />
            </span>
          ))}
        </div>
        {RACES.map((race, i) => (
          <Chip
            key={race.name}
            on={chosen === i}
            onClick={() => onChoose(i)}
            label={`${race.name}: ${race.health} health, ${race.mana} mana, ${race.gold} gold. ${race.setup}`}
            className={tallChipClass}
          >
            <span className="grid w-full grid-cols-[1fr_44px_44px_44px] items-center gap-1">
              <span className="flex flex-col py-1 text-left">
                <span>{race.name}</span>
                <span className="text-[12px] font-normal text-text2">{race.setup}</span>
              </span>
              {[race.health, race.mana, race.gold].map((v, k) => (
                <span key={k} className="text-center text-[14px]">
                  {v}
                </span>
              ))}
            </span>
          </Chip>
        ))}
      </div>
    </SheetFrame>
  );
}

/** The 8 classes, each with a line on what its card does. */
export function ClassSheet({
  chosen,
  onChoose,
  onClose,
}: {
  chosen: number;
  onChoose: (cls: number) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="Class" onClose={onClose} footer={doneButton(onClose)}>
      <div className="flex flex-col gap-2">
        {CLASSES.map((cls, i) => (
          <Chip
            key={cls.name}
            on={chosen === i}
            onClick={() => onChoose(i)}
            label={`${cls.name}: ${cls.note}`}
            className={tallChipClass}
          >
            <span className="flex w-full flex-col py-1 text-left">
              <span>{cls.name}</span>
              <span className="text-[12px] font-normal text-text2">{cls.note}</span>
            </span>
          </Chip>
        ))}
      </div>
    </SheetFrame>
  );
}
