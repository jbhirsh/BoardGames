/** A rowing boat with two hooded passengers, a lantern on its prow and the light and wake on the water. */
function Boat({ x, y, delay }: { x: number; y: number; delay: string }) {
  return (
    <g className="origin-bottom animate-castle-bob transform-fill" style={{ animationDelay: delay }}>
      <ellipse className="fill-castle-lit" cx={x + 38} cy={y + 12} rx="2.2" ry="7" opacity=".3" />
      <path
        className="fill-none stroke-castle-rim"
        d={`M${x - 6} ${y + 9}q10 3 22 2M${x + 20} ${y + 12}q9 1 18-2`}
        strokeWidth=".8"
        strokeLinecap="round"
        opacity=".55"
      />
      <circle cx={x + 37} cy={y - 12} r="13" fill="url(#castle-flame-glow)" />
      <g className="fill-castle-cloak stroke-castle-rim" strokeWidth=".6">
        <path d={`M${x + 6} ${y + 1}c0-7 2-11 5.5-12.5c3 1 5 3 4.5 6c2 1.5 3 4 3 6.5z`} />
        <path d={`M${x + 19} ${y + 1}c0-6 2-9.5 5-10.5c3 1 4.5 3 4 5.5c1.5 1 2 3 2 5z`} />
      </g>
      <path
        className="fill-castle-boat"
        d={`M${x - 3} ${y - 3}C${x + 2} ${y + 2} ${x + 10} ${y + 1} ${x + 18} ${y + 1}S${x + 32} ${y} ${x + 39} ${y - 5}C${x + 37} ${y + 5} ${x + 29} ${y + 9} ${x + 18} ${y + 9}S${x + 1} ${y + 6} ${x - 3} ${y - 3}Z`}
      />
      <path
        className="fill-none stroke-castle-timber"
        d={`M${x - 3} ${y - 3}C${x + 2} ${y + 2} ${x + 10} ${y + 1} ${x + 18} ${y + 1}S${x + 32} ${y} ${x + 39} ${y - 5}`}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        className="fill-none stroke-castle-boat-line"
        d={`M${x + 1} ${y + 3}C${x + 10} ${y + 6} ${x + 27} ${y + 6} ${x + 36} ${y + 1}`}
        strokeWidth=".7"
      />
      <path className="fill-none stroke-castle-timber" d={`M${x + 35} ${y - 3}V${y - 11}q0-3 3-3`} />
      <path
        className="fill-castle-lit stroke-castle-lantern"
        d={`M${x + 35.5} ${y - 13}h5l-1 6h-3z`}
        strokeWidth=".6"
      />
    </g>
  );
}

/**
 * A dark steam train with lit windows. It inches off the page, comes back and runs into the tunnel. It only turns
 * round out of sight, so it's never seen to flip.
 */
function Train() {
  // The train's smoke: where each puff sits when nothing moves, nearest the funnel first, and when it sets off.
  const PUFFS = [
    { still: 'translate(-3px, -5px) scale(0.9)', delay: '0s' },
    { still: 'translate(-16px, -11px) scale(1.4)', delay: '-2.2s' },
    { still: 'translate(-31px, -16px) scale(1.9)', delay: '-4.4s' },
    { still: 'translate(-48px, -20px) scale(2.4)', delay: '-6.6s' },
    { still: 'translate(-66px, -24px) scale(2.9)', delay: '-8.8s' },
  ];
  return (
    <g className="origin-[310px_305px] animate-castle-run">
      {[262, 289].map((x) => (
        <g key={x}>
          <rect className="fill-castle-train" x={x} y="299" width="25" height="13" rx="2" />
          <rect className="fill-castle-train-roof" x={x} y="297.5" width="25" height="2.5" rx="1.2" />
          {[4, 11, 18].map((dx) => (
            <rect key={dx} className="fill-castle-carriage" x={x + dx} y="302.5" width="3.5" height="4" rx=".6" />
          ))}
          <circle className="fill-castle-wheel" cx={x + 6} cy="313" r="2.5" />
          <circle className="fill-castle-wheel" cx={x + 19} cy="313" r="2.5" />
        </g>
      ))}
      <path className="fill-castle-train" d="M316 312v-17h-2v-3h18v3h-2v5h19q4 0 4 4v8l7 8h-9v-8Z" />
      <rect className="fill-castle-train" x="343" y="292" width="5" height="9" />
      <rect className="fill-castle-carriage" x="320" y="298" width="5" height="5" rx=".6" />
      {[322, 335, 347].map((x) => (
        <circle key={x} className="fill-castle-wheel" cx={x} cy="313" r="3" />
      ))}
      {PUFFS.map(({ still, delay }) => (
        <circle
          key={delay}
          className="origin-center animate-castle-steam transform-fill"
          style={{ transform: still, animationDelay: delay }}
          cx="345.5"
          cy="287"
          r="5"
          fill="url(#castle-steam)"
        />
      ))}
    </g>
  );
}

/** The hill at the viaduct's end, with the tunnel's mouth and the smoke of a train inside. */
function Tunnel() {
  return (
    <>
      <path
        className="fill-castle-crag"
        d="M194 316c8-10 12-22 23-25 3-11 11-21 21-20 10-6 21 3 24 14 6 7 6 19 8 31Z"
      />
      <path className="fill-castle-roof" d="M208 291l5-14 5 14zM219 279l6-17 6 17zM255 280l4-12 4 12z" />
      <path className="fill-castle-deck" d="M237 316v-16a13 14 0 0 1 26 0v16h-4v-16a9 10 0 0 0-18 0v16Z" />
      <path className="fill-castle-rider" d="M241 316v-16a9 10 0 0 1 18 0v16Z" />
    </>
  );
}

/** Below the castle: the crag, the lake with its mist, reflections and boats, and the train on its viaduct. */
export default function CastleLake() {
  // Each lit window's light on the water: where it falls, and how wide.
  const REFLECTIONS = [
    { x: 55, w: 10 },
    { x: 99, w: 10 },
    { x: 143, w: 12 },
    { x: 203, w: 14 },
  ];
  // Each line of a reflection: how far down, and how much of its width and light it keeps.
  const RIPPLES = [
    { y: 345, width: 1, opacity: 0.55 },
    { y: 351, width: 0.7, opacity: 0.44 },
    { y: 358, width: 0.45, opacity: 0.33 },
    { y: 366, width: 0.25, opacity: 0.22 },
  ];
  // Where each boat rides, and how far into its bob it starts.
  const BOATS = [
    { x: 22, y: 366, delay: '0s' },
    { x: 92, y: 372, delay: '-1.5s' },
    { x: 164, y: 362, delay: '-3s' },
  ];
  return (
    <g>
      <path className="fill-castle-crag" d="M0 344v-22l24-10 20 4 16-7 40 9 44-8 38 9 46-7 30 8 40-6 34 12 10 18Z" />
      <rect y="338" width="370" height="46" fill="url(#castle-lake)" />
      <ellipse cx="60" cy="338" rx="150" ry="16" fill="url(#castle-mist)" />
      <ellipse cx="250" cy="346" rx="170" ry="14" fill="url(#castle-mist)" />
      {REFLECTIONS.flatMap(({ x, w }) =>
        RIPPLES.map((ripple) => (
          <rect
            key={`${x} ${ripple.y}`}
            className="fill-castle-lit"
            x={x - (w * ripple.width) / 2}
            y={ripple.y}
            width={w * ripple.width}
            height="2"
            rx="1"
            opacity={ripple.opacity}
          />
        )),
      )}
      {BOATS.map((boat) => (
        <Boat key={boat.x} {...boat} />
      ))}
      <g transform="translate(0 20)">
        <path
          className="fill-castle-viaduct"
          fillRule="evenodd"
          d="M236 316h134v64H236ZM244 366v-26a11 11 0 0 1 22 0v26ZM274 366v-26a11 11 0 0 1 22 0v26ZM304 366v-26a11 11 0 0 1 22 0v26ZM334 366v-26a11 11 0 0 1 22 0v26Z"
        />
        <rect className="fill-castle-deck" x="236" y="315" width="134" height="6" />
        <clipPath id="castle-track">
          <rect x="250" y="240" width="120" height="90" />
        </clipPath>
        <Tunnel />
        <g clipPath="url(#castle-track)">
          <Train />
        </g>
        <g className="animate-castle-inside opacity-0">
          {['0s', '-3.6s', '-7.2s'].map((delay) => (
            <circle
              key={delay}
              className="origin-center animate-castle-steam transform-fill"
              style={{ animationDelay: delay }}
              cx="236"
              cy="266"
              r="4"
              fill="url(#castle-steam)"
            />
          ))}
        </g>
      </g>
    </g>
  );
}
