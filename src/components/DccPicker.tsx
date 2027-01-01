// Dungeon Crawler Carl's picker: the floor, tapped on the living dungeon, and who is playing. The mode and the floors
// won sit on the sheet's title row. A floor cleared at Game end opens it, clears that floor and walks on to the next.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CrawlerFace } from './CrawlerFace';
import ModeMenu from './ModeMenu';
import { Capsule, Peek, Person } from './pickerParts';
import Segmented from './Segmented';
import { useScene, type DccScene, type DungeonView, type Shaft } from '../hooks/useScene';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { FLOOR_COUNT, floorStatus, type Who } from '../utils/campaignPicker';
import { present } from '../../shared/must.ts';

const FLOORS = Array.from({ length: FLOOR_COUNT }, (_, i) => i + 1);

/** When a floor just won clears, when the crawlers set off for the next, and when the sheet closes, in ms. */
const CLEARS = 500;
const MOVES_ON = 3100;
const CLOSES = 6000;
/** How long a crawler just tapped pulls its face. */
const LIVELY = 1200;
/** How long a win waits for a dungeon that doesn’t come before the sheet closes. */
const GIVES_UP = 8000;

const keyClass =
  'sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2.5 focus-visible:left-2.5 focus-visible:z-1 focus-visible:rounded-control focus-visible:bg-surface focus-visible:px-2.5 focus-visible:py-1.5 focus-visible:outline-2 focus-visible:outline-blue';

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

function Open({
  picker,
  view,
  win,
  onStep,
  onDone,
  onPlayers,
}: {
  picker: CampaignPickerState;
  view: DungeonView;
  /** The floor just won, being cleared, or null. */
  win: number | null;
  onStep: (step: number) => void;
  onDone: () => void;
  onPlayers: (n: number) => void;
}) {
  const scene = useScene('dcc');
  const [lively, setLively] = useState<'carl' | 'donut' | null>(null);
  useEffect(() => {
    if (lively === null) return;
    const rest = setTimeout(() => setLively(null), LIVELY);
    return () => clearTimeout(rest);
  }, [lively]);
  const done = useEffectEvent(() => onDone());
  const step = useEffectEvent((n: number) => onStep(n));
  // The win plays once there is a dungeon to play it in.
  useEffect(() => {
    if (win === null) return;
    const timers = scene
      ? [setTimeout(() => step(1), CLEARS), setTimeout(() => step(2), MOVES_ON), setTimeout(() => done(), CLOSES)]
      : [setTimeout(() => done(), GIVES_UP)];
    return () => timers.forEach(clearTimeout);
  }, [scene, win]);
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
        <div className="relative mx-auto aspect-3/4 w-[min(100%,max(220px,calc((88dvh-230px)*0.75)))] flex-none">
          <Dungeon scene={scene} view={view} onPick={picker.pickFloor} />
          {/* The floors are tapped on the picture; these are the same three for a keyboard or screen reader. */}
          <div role="group" aria-label="Floor">
            {FLOORS.map((n) => {
              const status = floorStatus(picker, n);
              return (
                <button
                  key={n}
                  type="button"
                  className={keyClass}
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
        {(['carl', 'donut'] as const).map((c) => (
          <Person
            key={c}
            row
            name={c === 'carl' ? 'Carl' : 'Donut'}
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

export default function DccPicker({
  picker,
  win,
  onPlayers,
  onWinShown,
}: {
  picker: CampaignPickerState;
  /** The floor just won, to clear in the dungeon, or null. */
  win: number | null;
  onPlayers: (n: number) => void;
  onWinShown: () => void;
}) {
  const [open, setOpen] = useState(false);
  /** How far through showing a win: before it, cleared, then on the next floor. */
  const [step, setStep] = useState(0);
  const campaign = picker.mode === 'campaign';
  const elsewhere = campaign && picker.floor !== picker.next;
  const show = (now: boolean) => {
    setOpen(now);
    if (now) return;
    setStep(0);
    onWinShown();
  };
  const view: DungeonView = {
    mode: picker.mode,
    floor: win !== null && step < 2 ? win : picker.floor,
    cleared: win !== null && step < 1 ? win - 1 : picker.cleared,
    who: { carl: picker.who !== 'donut', donut: picker.who !== 'carl' },
  };
  const peek = (
    <Peek
      text={picker.floor <= picker.cleared ? 'You cleared this one.' : 'Looking ahead.'}
      back={`Back to Floor ${picker.next}`}
      onBack={() => picker.pickFloor(picker.next)}
    />
  );
  const sheetOpen = open || win !== null;
  return (
    <>
      <Capsule
        title={`Floor ${picker.floor}`}
        detail={<span>{campaign ? floorStatus(picker, picker.floor) : 'Arcade'}</span>}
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
        <Open picker={picker} view={view} win={win} onStep={setStep} onDone={() => show(false)} onPlayers={onPlayers} />
        {elsewhere && win === null && <div className="-mx-4 -mt-3">{peek}</div>}
      </Capsule>
      {elsewhere && !sheetOpen && peek}
    </>
  );
}
