// Dungeon Crawler Carl's picker: Campaign or Arcade, the floor in the living dungeon, and who is playing.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Capsule, Peek, Person } from './pickerParts';
import Segmented from './Segmented';
import { useScene, type DccScene, type Shaft } from '../hooks/useScene';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { FLOOR_COUNT, floorStatus, type Who } from '../utils/campaignPicker';
import { present } from '../../shared/must.ts';

const FLOORS = Array.from({ length: FLOOR_COUNT }, (_, i) => i + 1);

/** The dungeon shaft, kept on the picked floor. */
function Dungeon({ scene, picker }: { scene: DccScene; picker: CampaignPickerState }) {
  const host = useRef<HTMLDivElement>(null);
  const shaft = useRef<Shaft | null>(null);
  const picked = useEffectEvent((n: number) => picker.pickFloor(n));
  const view = {
    floor: picker.floor,
    camp: picker.mode === 'campaign',
    nx: picker.next,
    status: FLOORS.map((n) => floorStatus(picker, n)),
  };
  const shown = useEffectEvent(() => view);
  useEffect(() => {
    const box = present(host.current);
    const made = scene.make(box);
    shaft.current = made;
    made.onpick((n) => picked(n));
    made.draw(shown());
    made.open(shown().floor);
    const tap = (e: MouseEvent) => {
      const floor = (e.target as Element).closest<HTMLElement>('[data-f]')?.dataset.f;
      if (floor) picked(Number(floor));
    };
    box.addEventListener('click', tap);
    return () => {
      box.removeEventListener('click', tap);
      made.stop();
      box.replaceChildren();
    };
  }, [scene]);
  useEffect(() => {
    present(shaft.current).draw(shown());
  }, [picker.floor, picker.mode, picker.next, picker.tries, picker.cleared]);
  return <div ref={host} className="scene relative isolate h-62.5 overflow-hidden rounded-panel sm:h-90" />;
}

function Open({ picker, onPlayers }: { picker: CampaignPickerState; onPlayers: (n: number) => void }) {
  const scene = useScene('dcc');
  const choose = (who: Who) => {
    picker.setWho(who);
    onPlayers(who === 'both' ? 2 : 1);
  };
  const toggle = (crawler: 'carl' | 'donut') => {
    const other: Who = crawler === 'carl' ? 'donut' : 'carl';
    if (picker.who === 'both') choose(other);
    else if (picker.who === other) choose('both');
  };
  return (
    <>
      <Segmented
        fill
        label="Mode"
        value={picker.mode}
        onChange={picker.setMode}
        items={[
          { key: 'campaign', label: 'Campaign' },
          { key: 'arcade', label: 'Arcade' },
        ]}
      />
      {scene && <Dungeon scene={scene} picker={picker} />}
      <Segmented
        fill
        label="Floor"
        value={String(picker.floor)}
        onChange={(n) => picker.pickFloor(Number(n))}
        items={FLOORS.map((n) => ({ key: String(n), label: `Floor ${n}` }))}
      />
      <div role="group" aria-label="Who’s playing" className="flex gap-2">
        {(['carl', 'donut'] as const).map((c) => (
          <Person
            key={c}
            name={c === 'carl' ? 'Carl' : 'Donut'}
            picture={scene?.[c]}
            on={picker.who === 'both' || picker.who === c}
            onClick={() => toggle(c)}
          />
        ))}
      </div>
    </>
  );
}

export default function DccPicker({
  picker,
  onPlayers,
}: {
  picker: CampaignPickerState;
  onPlayers: (n: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const campaign = picker.mode === 'campaign';
  const elsewhere = campaign && picker.floor !== picker.next;
  return (
    <>
      <Capsule
        title={`Floor ${picker.floor}`}
        detail={<span>{campaign ? floorStatus(picker, picker.floor) : 'Arcade'}</span>}
        open={open}
        onOpen={setOpen}
      >
        <Open picker={picker} onPlayers={onPlayers} />
      </Capsule>
      {elsewhere && (
        <Peek
          text={picker.floor <= picker.cleared ? 'You cleared this one.' : 'Looking ahead.'}
          back={`Back to Floor ${picker.next}`}
          onBack={() => picker.pickFloor(picker.next)}
        />
      )}
    </>
  );
}
