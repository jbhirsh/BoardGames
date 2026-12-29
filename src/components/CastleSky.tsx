import { BRIGHT_STARS, CANDLES, STARS } from '../data/castleDrawing';

/** One floating candle: its glow, its wax and the flame that leans as it burns. */
function Candle({ x, y, size, flame }: { x: number; y: number; size: number; flame: number }) {
  // How long each pace of a flame takes, and how far into it it starts.
  const FLAMES = [
    { animationDuration: '2.9s', animationDelay: '0s' },
    { animationDuration: '3.4s', animationDelay: '-1.2s' },
    { animationDuration: '3.9s', animationDelay: '-2.3s' },
  ];
  const pace = FLAMES[flame % FLAMES.length];
  return (
    <g>
      <circle
        className="animate-castle-glow"
        style={{ animationDelay: pace.animationDelay }}
        cx={x}
        cy={y - 5 * size}
        r={14 * size}
        fill="url(#castle-flame-glow)"
      />
      <g transform={`translate(${x} ${y}) scale(${size})`}>
        <path d="M-1.7 0h3.4l-.3 17h-2.8z" fill="url(#castle-wax)" />
        <path className="stroke-castle-wick" d="M0 0v-2" strokeWidth=".7" />
        <g className="origin-bottom animate-castle-burn transform-fill" style={pace}>
          <path
            className="fill-castle-flame"
            d="M0-11C1-7.5 2.6-6 2.6-4S1.3-1 0-1s-2.6-1-2.6-3S-1-7.5 0-11Z"
            opacity=".9"
          />
          <path
            className="fill-castle-flame-core"
            d="M0-7.5c.7 2 1.4 2.9 1.4 4.1S.7-1.6 0-1.6s-1.4-.6-1.4-1.8S-.7-5.5 0-7.5Z"
          />
        </g>
      </g>
    </g>
  );
}

/** The night sky behind the castle: stars, the moon, the far hills and the floating candles. */
export default function CastleSky() {
  const STAR_TINTS = ['fill-castle-white', 'fill-castle-star-blue', 'fill-castle-star-warm'];
  // How long each pace of twinkle takes, and how far into it it starts.
  const TWINKLES = [
    { animationDuration: '5.3s', animationDelay: '0s' },
    { animationDuration: '6.7s', animationDelay: '-2s' },
    { animationDuration: '4.4s', animationDelay: '-3s' },
    { animationDuration: '8.1s', animationDelay: '-1s' },
    { animationDuration: '7.2s', animationDelay: '-5s' },
  ];
  return (
    <g>
      <rect width="370" height="384" fill="url(#castle-night)" />
      {STARS.map(([x, y, r, tint, opacity, twinkle]) => (
        <circle
          key={`${x} ${y}`}
          className={`${STAR_TINTS[tint]} ${twinkle < 0 ? '' : 'animate-castle-twinkle'}`}
          style={TWINKLES[twinkle]}
          cx={x}
          cy={y}
          r={r}
          opacity={opacity}
        />
      ))}
      {BRIGHT_STARS.map(([x, y], i) => (
        <g key={`${x} ${y}`} className="animate-castle-twinkle" style={TWINKLES[i % TWINKLES.length]}>
          <circle cx={x} cy={y} r="4.5" fill="url(#castle-starlight)" />
          <circle className="fill-castle-white" cx={x} cy={y} r="1.1" />
        </g>
      ))}
      <circle cx="314" cy="52" r="56" fill="url(#castle-moonlight)" />
      <circle className="fill-castle-moon" cx="314" cy="52" r="27" />
      <circle className="fill-castle-crater" cx="305" cy="44" r="5" />
      <circle className="fill-castle-crater" cx="322" cy="63" r="3.5" />
      <path className="fill-castle-hill" d="M0 270l34-46 28 28 42-46 46 56 78-30 56-32 46 50 40-28v108H0Z" />
      {CANDLES.map(([x, y, size], i) => (
        <Candle key={`${x} ${y}`} x={x} y={y} size={size} flame={i} />
      ))}
    </g>
  );
}
