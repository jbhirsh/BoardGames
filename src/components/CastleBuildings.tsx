import { Walker } from './CastleRooms';
import { SLITS, WALKERS, WAVES, arch, pennant, type Wave } from '../data/castleDrawing';
import { must } from '../../shared/must.ts';

const PENNANTS = ['fill-castle-red', 'fill-castle-yellow', 'fill-castle-blue', 'fill-castle-green'];

/** A pennant on its pole, waving unless `still`. */
function Flag({ x, y, wave, fill, still }: { x: number; y: number; wave: Wave; fill: string; still: boolean }) {
  // The last frame is the first again, so the loop has no jump.
  const frames = Array.from({ length: wave.frames + 1 }, (_, i) => pennant(x, y, wave, i % wave.frames));
  return (
    <path className={fill} d={frames[0]}>
      {!still && (
        <animate
          attributeName="d"
          dur={`${wave.seconds}s`}
          begin={`${wave.begin}s`}
          repeatCount="indefinite"
          values={frames.join(';')}
        />
      )}
    </path>
  );
}

/** A tower: its stone, the ledge, the pointed roof and a pennant in one of the four colours, its `flag`'th. */
function Tower({
  x,
  w,
  top,
  roof,
  flag,
  still,
}: {
  x: number;
  w: number;
  top: number;
  roof: number;
  flag: number;
  still: boolean;
}) {
  const cx = x + w / 2;
  return (
    <g>
      <rect x={x} y={top} width={w} height={322 - top} fill="url(#castle-stone)" />
      <rect className="fill-castle-cap" x={x - 3} y={top - 4} width={w + 6} height="8" rx="1.5" />
      <path
        className="fill-castle-roof"
        d={`M${x - 5} ${top - 3}Q${cx - 3} ${top - roof * 0.45} ${cx} ${top - roof}Q${cx + 3} ${top - roof * 0.45} ${x + w + 5} ${top - 3}Z`}
      />
      <path className="stroke-castle-pole" d={`M${cx} ${top - roof}v-13`} strokeWidth="1.2" />
      <Flag
        x={cx}
        y={top - roof - 13}
        wave={must(WAVES[flag])}
        fill={must(PENNANTS[flag % PENNANTS.length])}
        still={still}
      />
    </g>
  );
}

/** A small turret hung off a tower, with one lit slit. */
function Turret({ cx, y, w, h, roof }: { cx: number; y: number; w: number; h: number; roof: number }) {
  const x = cx - w / 2;
  return (
    <g>
      <path className="fill-castle-cap" d={`M${x} ${y + h}l${w / 2} 9 ${w / 2}-9z`} />
      <rect x={x} y={y} width={w} height={h} fill="url(#castle-stone)" />
      <path className="fill-castle-roof" d={`M${x - 2} ${y}L${cx} ${y - roof}L${x + w + 2} ${y}Z`} />
      <path className="fill-castle-glow" d={arch(cx, y + 7, 3, 7)} />
    </g>
  );
}

/**
 * The castle's walls, towers, turrets and great hall. The games' windows go over it. The hall's windows show people
 * walking by once `busy`.
 */
export default function CastleBuildings({ busy, still }: { busy: boolean; still: boolean }) {
  return (
    <g>
      <path className="fill-castle-wall" d="M52 262h60v-9h8v9h9v-9h8v9h80v-9h8v9h9v-9h8v9h70v68H52Z" />
      <Tower x={36} w={34} top={244} roof={42} flag={0} still={still} />
      <Turret cx={76} y={210} w={9} h={26} roof={22} />
      <Tower x={84} w={30} top={206} roof={52} flag={1} still={still} />
      <Tower x={124} w={38} top={166} roof={58} flag={2} still={still} />
      <Turret cx={167} y={158} w={10} h={34} roof={28} />
      <rect className="fill-castle-hall" x="160" y="230" width="86" height="92" />
      <path className="fill-castle-roof" d="M152 232l51-42 51 42Z" />
      <circle className="fill-castle-lit" cx="203" cy="216" r="7" />
      <path className="stroke-castle-hall" d="M196 216h14M203 209v14" />
      {[170, 236].map((x) => (
        <g key={x}>
          <path className="fill-castle-lit" d={arch(x, 247, 16, 43)} opacity=".85" />
          {busy && (
            <>
              <clipPath id={`castle-hall-${x}`}>
                <path d={arch(x, 247, 16, 43)} />
              </clipPath>
              <g clipPath={`url(#castle-hall-${x})`}>
                {WALKERS.filter((walker) => walker.hall === x).map((walker) => (
                  <Walker key={walker.delay} {...walker} />
                ))}
              </g>
            </>
          )}
          <path className="stroke-castle-glass" d={`M${x} 250v40M${x - 5} 268h10`} strokeWidth=".8" />
        </g>
      ))}
      <Tower x={188} w={32} top={118} roof={62} flag={3} still={still} />
      <Turret cx={224} y={140} w={9} h={30} roof={26} />
      <Tower x={248} w={36} top={194} roof={54} flag={4} still={still} />
      <Turret cx={286} y={206} w={8} h={24} roof={22} />
      <Tower x={294} w={30} top={226} roof={42} flag={5} still={still} />
      {SLITS.map(([x, y]) => (
        <path key={`${x} ${y}`} className="fill-castle-slit" d={arch(x, y, 5, 10)} opacity=".55" />
      ))}
    </g>
  );
}
