// Dungeon Crawler Carl's picker: the floor, tapped on the living dungeon, and who is playing. The mode and the floors
// won sit on the sheet's title row. A floor cleared at Game end opens it, clears that floor and walks on to the next.
// Before anyone has picked, the dungeon is also drawn on the page (DccInline).
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CrawlerFace } from './CrawlerFace';
import ModeMenu from './ModeMenu';
import { Capsule, Peek, Person, unseenKeyClass } from './pickerParts';
import Segmented from './Segmented';
import { useScene, type DccScene, type DungeonView, type Shaft } from '../hooks/useScene';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { CRAWLER_AT_REST, FLOOR_COUNT, floorStatus, type Who } from '../utils/campaignPicker';
import { present } from '../../shared/must.ts';

const FLOORS = Array.from({ length: FLOOR_COUNT }, (_, i) => i + 1);

/** In ms: when a floor just won clears, the crawlers set off for the next, and the sheet closes. */
const CLEARS = 500;
const MOVES_ON = 3100;
const CLOSES = 6000;
/** How long a crawler just tapped pulls its face. */
const LIVELY = 1200;
/** How long a win waits for a dungeon that doesn’t come before the sheet closes. */
const GIVES_UP = 8000;

const CRAWLERS = ['carl', 'donut'] as const;
const NAMES = { carl: 'Carl', donut: 'Donut' };

/** The dungeon's size. As tall as the sheet allows, or short enough to leave the page's own lines in view. */
const SHEET_WIDTH = 'w-[min(100%,max(220px,calc((88dvh-230px)*0.75)))]';
const PAGE_WIDTH = 'w-[min(100%,max(220px,calc(40dvh*0.75)))]';

const viewOf = (picker: CampaignPickerState, floor: number, cleared: number): DungeonView => ({
  mode: picker.mode,
  floor,
  cleared,
  who: { carl: picker.who !== 'donut', donut: picker.who !== 'carl' },
});

/** The dungeon's three floors, drawn as the view says. A tap on one picks it. */
function Dungeon({ scene, view, onPick }: { scene: DccScene; view: DungeonView; onPick: (floor: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const shaft = useRef<Shaft | null>(null);
  const picked = useEffectEvent((n: number) => onPick(n));
  const shown = useEffectEvent(() => view);
  useEffect(() => {
    const box = present(host.current);
    const made = scene.make(box);
    shaft.current = made;
    made.onpick((n) => picked(n));
    made.draw(shown());
    made.open();
    return () => {
      made.stop();
      box.replaceChildren();
    };
  }, [scene]);
  useEffect(() => {
    present(shaft.current).draw(shown());
  }, [view.floor, view.mode, view.cleared, view.who.carl, view.who.donut]);
  return <div ref={host} className="delve size-full" />;
}

/** The dungeon with its floors, and the crawlers' buttons under it. */
function Choices({
  picker,
  view,
  scene,
  width,
  onPlayers,
}: {
  picker: CampaignPickerState;
  view: DungeonView;
  scene: DccScene | null;
  width: string;
  onPlayers: (n: number) => void;
}) {
  const [lively, setLively] = useState<'carl' | 'donut' | null>(null);
  useEffect(() => {
    if (lively === null) return;
    const rest = setTimeout(() => setLively(null), LIVELY);
    return () => clearTimeout(rest);
  }, [lively]);
  const choose = (who: Who) => {
    picker.setWho(who);
    onPlayers(who === 'both' ? 2 : 1);
  };
  const toggle = (crawler: 'carl' | 'donut') => {
    const other: Who = crawler === 'carl' ? 'donut' : 'carl';
    if (picker.who === 'both') {
      setLively(null);
      return choose(other);
    }
    // Joining, or a tap on the only crawler in, which stays: either way it pulls a face.
    setLively(crawler);
    if (picker.who === other) choose('both');
  };
  return (
    <>
      {scene ? (
        <div className={`relative mx-auto aspect-3/4 flex-none ${width}`}>
          <Dungeon scene={scene} view={view} onPick={picker.pickFloor} />
          {/* The floors are tapped on the picture; these are the same three for a keyboard or screen reader. */}
          <div role="group" aria-label="Floor">
            {FLOORS.map((n) => {
              const status = floorStatus(picker, n);
              return (
                <button
                  key={n}
                  type="button"
                  className={unseenKeyClass}
                  aria-label={`Floor ${n}${status && `, ${status.toLowerCase()}`}`}
                  aria-pressed={view.floor === n}
                  onClick={() => picker.pickFloor(n)}
                >
                  Floor {n}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        // With no picture yet, or none to be had, the floors are plain buttons.
        <Segmented
          fill
          label="Floor"
          value={String(view.floor)}
          onChange={(n) => picker.pickFloor(Number(n))}
          items={FLOORS.map((n) => ({ key: String(n), label: `Floor ${n}` }))}
        />
      )}
      <div role="group" aria-label="Who’s playing" className="flex gap-2">
        {CRAWLERS.map((c) => (
          <Person
            key={c}
            row
            name={NAMES[c]}
            portrait={
              scene && <CrawlerFace faces={scene.faces[c]} crawler={c} on={view.who[c]} tapped={lively === c} />
            }
            on={view.who[c]}
            onClick={() => toggle(c)}
          />
        ))}
      </div>
    </>
  );
}

/** The same choices on the page, for someone who hasn't picked yet. */
export function DccInline({ picker, onPlayers }: { picker: CampaignPickerState; onPlayers: (n: number) => void }) {
  const scene = useScene('dcc');
  return (
    <div className="flex flex-col gap-3 px-4 pt-3">
      <Choices
        picker={picker}
        view={viewOf(picker, picker.floor, picker.cleared)}
        scene={scene}
        width={PAGE_WIDTH}
        onPlayers={onPlayers}
      />
    </div>
  );
}

export default function DccPicker({
  picker,
  win,
  open,
  onOpen,
  onPlayers,
  onWinShown,
}: {
  picker: CampaignPickerState;
  /** The floor just won, to clear in the dungeon, or null. */
  win: number | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  onPlayers: (n: number) => void;
  onWinShown: () => void;
}) {
  const scene = useScene('dcc');
  /** How far through showing a win: before it, cleared, then on the next floor. */
  const [step, setStep] = useState(0);
  const campaign = picker.mode === 'campaign';
  const elsewhere = campaign && picker.floor !== picker.next;
  const show = (now: boolean) => {
    onOpen(now);
    if (now) return;
    setStep(0);
    onWinShown();
  };
  const sheetOpen = open || win !== null;
  const done = useEffectEvent(() => show(false));
  // The win plays once there is a dungeon to play it in.
  useEffect(() => {
    if (win === null) return;
    const timers = scene
      ? [setTimeout(() => setStep(1), CLEARS), setTimeout(() => setStep(2), MOVES_ON), setTimeout(() => done(), CLOSES)]
      : [setTimeout(() => done(), GIVES_UP)];
    return () => timers.forEach(clearTimeout);
  }, [scene, win]);
  const view = viewOf(
    picker,
    win !== null && step < 2 ? win : picker.floor,
    win !== null && step < 1 ? win - 1 : picker.cleared,
  );
  const crew = CRAWLERS.filter((c) => view.who[c]);
  const peek = (
    <Peek
      text={picker.floor <= picker.cleared ? 'You cleared this one.' : 'Looking ahead.'}
      back={`Back to Floor ${picker.next}`}
      onBack={() => picker.pickFloor(picker.next)}
    />
  );
  return (
    <>
      <Capsule
        title={`Floor ${picker.floor}`}
        detail={
          <>
            {!campaign && <span>Arcade</span>}{' '}
            <span className="sr-only">with {crew.map((c) => NAMES[c]).join(' and ')}</span>
            {scene && (
              <span aria-hidden="true" className="flex *:not-first:-ml-1.5">
                {crew.map((c) => (
                  <img
                    key={c}
                    src={scene.faces[c][CRAWLER_AT_REST[c]]}
                    alt=""
                    className="size-5.5 rounded-full object-cover"
                  />
                ))}
              </span>
            )}
          </>
        }
        heading="Dungeon Crawler Carl"
        compact
        aside={
          <div className="flex items-center gap-2">
            <ModeMenu mode={picker.mode} onChange={picker.setMode} />
            {campaign && (
              <span className="text-[12px] font-semibold whitespace-nowrap text-blue">
                {view.cleared}/{FLOOR_COUNT} won
              </span>
            )}
          </div>
        }
        open={sheetOpen}
        onOpen={show}
      >
        <Choices picker={picker} view={view} scene={scene} width={SHEET_WIDTH} onPlayers={onPlayers} />
        {elsewhere && win === null && <div className="-mx-4 -mt-3">{peek}</div>}
      </Capsule>
      {elsewhere && !sheetOpen && peek}
    </>
  );
}
