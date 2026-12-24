import { useEffect, useState } from 'react';
import { CLASSES, CRAWLERS, DIFFICULTIES, FLOORS, RACES } from '../data/campaignSheet';
import type { CampaignGameId } from '../data/scoreCalculators';
import {
  campaignScore,
  editFloor,
  floorScore,
  freshCampaign,
  isComplete,
  loadCampaign,
  nextFloor,
  playing,
  racesOpen,
  recordFloor,
  spendableXp,
  startingStats,
  type Campaign,
} from '../utils/campaignSheet';
import { safeStorage } from '../client/safeStorage';
import { BenefitsSheet, UpgradeGoldSheet } from './CampaignBenefitsSheet';
import CampaignFloorSheet from './CampaignFloorSheet';
import { ClassSheet, CrawlerSheet, RaceSheet } from './CampaignCrawlerSheets';
import { Chip, Row, StatIcon } from './CampaignParts';
import { useConfirm } from './ConfirmSheet';
import ScoringRules from './ScoringRules';
import { useScoringLines } from '../hooks/useScoringLines';
import SheetFrame from './SheetFrame';
import { nameInputClass, noteClass, panelClass, quietButtonClass, wideNextClass } from './scorePadClasses';

type Sheet =
  | { kind: 'party' }
  | { kind: 'crawler' | 'race' | 'class'; who: number }
  | { kind: 'floor'; floor: number }
  | { kind: 'benefits' }
  | { kind: 'gold'; benefit: number };

const keyFor = (game: CampaignGameId) => `gameroom:score:${game}`;

function load(game: CampaignGameId): Campaign {
  let saved: unknown;
  try {
    saved = JSON.parse(safeStorage.get(keyFor(game)) ?? 'null');
  } catch {
    // Unreadable text is left as nothing, which loads as a fresh campaign.
  }
  return loadCampaign(saved);
}

/**
 * Dungeon Crawler Carl's campaign sheet (data/campaignSheet.ts has its lists,
 * utils/campaignSheet.ts its rules): the paper sheet the rulebook has players
 * keep from session to session, with nothing typed but the party's name.
 * Top to bottom:
 *   - Where the party is: its name, difficulty and crawlers, the next floor,
 *     the campaign score so far and a tile for each floor cleared and the next.
 *     A tile opens that floor to record it, or to look at it and edit it.
 *   - A card of rows opening sheets: the party, each crawler (their starting
 *     health, mana and gold until Floor 2 brings race and class) and the
 *     benefits (XP left to spend).
 *   - Scoring Rules and Win or lose, two closed cards with the rulebook pages.
 *   - New campaign, which asks first.
 * Kept in localStorage, so it is there next session.
 */
export default function CampaignSheetPad({ game }: { game: CampaignGameId }) {
  const { ask, dialog } = useConfirm();
  const lines = useScoringLines(game)(null);
  const [campaign, setCampaign] = useState(() => load(game));
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [benefitsWho, setBenefitsWho] = useState(0);

  useEffect(() => {
    safeStorage.set(keyFor(game), JSON.stringify(campaign));
  }, [game, campaign]);

  const update = (change: (c: Campaign) => Campaign) => setCampaign(change);
  const close = () => setSheet(null);
  const next = nextFloor(campaign);
  const complete = isComplete(campaign);
  const shown = campaign.floors.slice(0, complete ? FLOORS : next + 1);
  const crew = playing(campaign);
  const setCrawler = (who: number, change: Partial<Campaign['crawlers'][number]>) =>
    update((c) => ({ ...c, crawlers: c.crawlers.map((x, i) => (i === who ? { ...x, ...change } : x)) }));

  const sub = [campaign.name.trim(), DIFFICULTIES[campaign.difficulty].name, campaign.two ? '2 crawlers' : '1 crawler']
    .filter(Boolean)
    .join(' · ');

  function newCampaign() {
    ask({
      title: 'Start a new campaign?',
      body: 'Every floor, benefit and choice is cleared.',
      yes: 'Start over',
      run: () => setCampaign(freshCampaign()),
    });
  }

  return (
    <>
      {dialog}
      <section className={`${panelClass} flex flex-col gap-3`} aria-label="Where you are">
        <div className={noteClass}>{sub}</div>
        <div className="text-[22px] font-semibold text-text">
          {complete ? 'Campaign complete' : `Floor ${next + 1} is next`}
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-[14px] font-medium text-text">{complete ? 'Final score' : 'Score so far'}</span>
          <span className="text-[22px] font-semibold text-blue">
            {String(campaignScore(campaign)).replace('-', '−')}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {shown.map((f, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSheet({ kind: 'floor', floor: i })}
              className={`flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-control border bg-bg p-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${i === next ? 'border-blue' : 'border-border'}`}
            >
              <span className={noteClass}>Floor {i + 1}</span>
              <span className="text-[16px] font-semibold text-text">
                {f.done ? floorScore(f, i) : <span className="text-[14px] text-blue">Record</span>}
              </span>
              <span className={noteClass}>
                {f.defeats ? `${f.defeats} ${f.defeats === 1 ? 'defeat' : 'defeats'}` : ' '}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className={panelClass} aria-label="Campaign sheet">
        <Row
          label="Party"
          value={campaign.name.trim() ? <span data-lint-input>{campaign.name.trim()}</span> : 'Name it'}
          onClick={() => setSheet({ kind: 'party' })}
        />
        {crew.map((who) => {
          const crawler = campaign.crawlers[who];
          const stats = startingStats(crawler);
          const chosen = racesOpen(campaign) && (crawler.race >= 0 || crawler.cls >= 0);
          return (
            <Row
              key={who}
              label={CRAWLERS[who].name}
              onClick={() => setSheet({ kind: 'crawler', who })}
              value={
                chosen ? (
                  [crawler.race >= 0 && RACES[crawler.race].name, crawler.cls >= 0 && CLASSES[crawler.cls].name]
                    .filter(Boolean)
                    .join(' ')
                ) : racesOpen(campaign) ? (
                  'Choose race and class'
                ) : (
                  <span className="flex items-center gap-3">
                    {[stats.health, stats.mana, stats.gold].map((v, k) => (
                      <span key={k} className="flex items-center gap-1">
                        <StatIcon kind={k as 0 | 1 | 2} />
                        {v}
                      </span>
                    ))}
                  </span>
                )
              }
            />
          );
        })}
        <Row
          label="Benefits"
          value={`${spendableXp(campaign)} XP left`}
          onClick={() => setSheet({ kind: 'benefits' })}
        />
      </section>

      <ScoringRules lines={lines.filter((l) => !l.outcome)} slug={game} />
      <ScoringRules title="Win or lose" lines={lines.filter((l) => l.outcome)} slug={game} />
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        <button type="button" className={`${quietButtonClass} flex-1`} onClick={newCampaign}>
          New campaign
        </button>
      </div>

      {sheet?.kind === 'party' && (
        <SheetFrame title="Party" onClose={close} footer={<DoneButton onClick={close} />}>
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className={noteClass}>Party name</span>
              <input
                className={`${nameInputClass} w-full flex-none`}
                value={campaign.name}
                maxLength={40}
                onChange={(e) => update((c) => ({ ...c, name: e.target.value }))}
              />
            </label>
            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Difficulty">
              {DIFFICULTIES.map((d, i) => (
                <Chip
                  key={d.name}
                  on={campaign.difficulty === i}
                  onClick={() => update((c) => ({ ...c, difficulty: i }))}
                >
                  {d.name}
                </Chip>
              ))}
            </div>
            <div className="flex gap-3" role="group" aria-label="Crawlers">
              <Chip className="flex-1" on={!campaign.two} onClick={() => update((c) => ({ ...c, two: false }))}>
                1 crawler
              </Chip>
              <Chip className="flex-1" on={campaign.two} onClick={() => update((c) => ({ ...c, two: true }))}>
                2 crawlers
              </Chip>
            </div>
            {campaign.two ? (
              <div className={noteClass}>With 2 crawlers, one plays Carl and the other Princess Donut.</div>
            ) : (
              <>
                <div className={noteClass}>Playing as</div>
                <div className="flex gap-3" role="group" aria-label="Playing as">
                  {CRAWLERS.map((c, i) => (
                    <Chip
                      key={c.name}
                      className="flex-1"
                      on={campaign.solo === i}
                      onClick={() => update((x) => ({ ...x, solo: i }))}
                    >
                      {c.name}
                    </Chip>
                  ))}
                </div>
              </>
            )}
          </div>
        </SheetFrame>
      )}

      {sheet?.kind === 'crawler' && (
        <CrawlerSheet
          campaign={campaign}
          who={sheet.who}
          onOpen={(kind) => setSheet({ kind, who: sheet.who })}
          onClose={close}
        />
      )}
      {sheet?.kind === 'race' && (
        <RaceSheet
          chosen={campaign.crawlers[sheet.who].race}
          onChoose={(race) => setCrawler(sheet.who, { race })}
          onClose={() => setSheet({ kind: 'crawler', who: sheet.who })}
        />
      )}
      {sheet?.kind === 'class' && (
        <ClassSheet
          chosen={campaign.crawlers[sheet.who].cls}
          onChoose={(cls) => setCrawler(sheet.who, { cls })}
          onClose={() => setSheet({ kind: 'crawler', who: sheet.who })}
        />
      )}

      {sheet?.kind === 'floor' && (
        <CampaignFloorSheet
          key={sheet.floor}
          campaign={campaign}
          floor={sheet.floor}
          onRecord={(result) => update((c) => recordFloor(c, sheet.floor, result))}
          onEdit={(ticks, bosses) => update((c) => editFloor(c, sheet.floor, ticks, bosses))}
          onClose={close}
        />
      )}

      {(sheet?.kind === 'benefits' || sheet?.kind === 'gold') && (
        <BenefitsSheet
          campaign={campaign}
          who={campaign.two ? benefitsWho : campaign.solo}
          onWho={setBenefitsWho}
          onToggleOnce={(who, benefit) =>
            update((c) => ({
              ...c,
              once: c.once.map((row, i) => (i === who ? row.map((b, j) => (j === benefit ? !b : b)) : row)),
            }))
          }
          onUndoUpgrade={(who, benefit) =>
            update((c) => {
              const at = c.upgrades.findLastIndex((u) => u.who === who && u.benefit === benefit);
              return { ...c, upgrades: c.upgrades.filter((_, i) => i !== at) };
            })
          }
          onAddUpgrade={(benefit) => setSheet({ kind: 'gold', benefit })}
          onClose={close}
        />
      )}
      {sheet?.kind === 'gold' && (
        <UpgradeGoldSheet
          benefit={sheet.benefit}
          onAdd={(gold) => {
            update((c) => ({
              ...c,
              upgrades: [...c.upgrades, { who: c.two ? benefitsWho : c.solo, benefit: sheet.benefit, gold }],
            }));
            setSheet({ kind: 'benefits' });
          }}
          onClose={() => setSheet({ kind: 'benefits' })}
        />
      )}
    </>
  );
}

function DoneButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={wideNextClass} onClick={onClick}>
      Done
    </button>
  );
}
